import {
  fetchInboxCountsSnapshot,
  fetchInboxSnapshot,
  INBOX_LIVE_POLL_INTERVAL_MS,
  shouldRunInboxPoll,
  type InboxPollTrigger,
} from "@/lib/notifications/inbox-live-poll";
import {
  ensureUserIdleListeners,
  isUserIdlePaused,
  subscribeUserIdleResume,
} from "@/lib/live-refresh/user-idle";
import type { InboxSnapshot } from "@/lib/notifications/inbox-read";
import {
  liveEventDelayMs,
  liveMessageHasTopic,
  skipIntervalForLive,
  STAFF_LIVE_STREAM_URL,
} from "@/lib/live/live-client";
import { subscribeLive } from "@/lib/live/live-connection";
import type { LiveClientMessage, LiveTopic } from "@/lib/live/live-events";
import {
  guardAfterAppliedResponse,
  guardAfterMarkRead,
  INBOX_LIVE_BROADCAST_CHANNEL,
  isReplayableLocalAcceptedRequest,
  shouldApplyInboxLiveResponse,
  type InboxCountsSnapshot,
  type InboxLiveBusMessage,
  type InboxSyncGuardState,
  emptyInboxSyncGuard,
} from "@/lib/notifications/inbox-live-sync";

export type InboxLiveSubscriberMode = "full" | "counts" | "listen-only";

export type InboxLiveSubscriber = {
  id: number;
  mode: InboxLiveSubscriberMode;
  locale: string;
  onFullSnapshot: (snapshot: InboxSnapshot) => void;
  onCounts: (snapshot: InboxCountsSnapshot) => void;
};

function createLocalTabId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `inbox-tab-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

const localTabId = createLocalTabId();

let subscriberIdSeq = 0;
let nextRequestId = 1;
let sharedGuard: InboxSyncGuardState = emptyInboxSyncGuard();
let lastAcceptedFull: { snapshot: InboxSnapshot; requestId: number } | null =
  null;
let lastAcceptedCounts: {
  snapshot: InboxCountsSnapshot;
  requestId: number;
} | null = null;

type CoordinatorInternals = {
  subscribers: Map<number, InboxLiveSubscriber>;
  inFlight: boolean;
  lastSuccessAt: number | null;
  lastBroadcastPollAt: number | null;
  rerunManual: boolean;
  rerunBroadcast: boolean;
  rerunLive: boolean;
  broadcastBypassCooldown: boolean;
  timer: ReturnType<typeof setInterval> | null;
  channel: BroadcastChannel | null;
  onFocus: (() => void) | null;
  onVisibility: (() => void) | null;
  unsubscribeIdle: (() => void) | null;
  /** Real-time stream (lib/live): unsubscribe, health and the pending debounce. */
  liveUnsubscribe: (() => void) | null;
  liveHealthy: boolean;
  liveTimer: ReturnType<typeof setTimeout> | null;
};

/** Topics that can change call logs, CS replies, requests & files or their unread counts. */
const INBOX_LIVE_TOPICS: readonly LiveTopic[] = ["notification", "ticket", "request"];

const internals: CoordinatorInternals = {
  subscribers: new Map(),
  inFlight: false,
  lastSuccessAt: null,
  lastBroadcastPollAt: null,
  rerunManual: false,
  rerunBroadcast: false,
  rerunLive: false,
  broadcastBypassCooldown: false,
  timer: null,
  channel: null,
  onFocus: null,
  onVisibility: null,
  unsubscribeIdle: null,
  liveUnsubscribe: null,
  liveHealthy: false,
  liveTimer: null,
};

function resolvePollLocale(): string {
  for (const sub of internals.subscribers.values()) {
    if (sub.mode === "full") return sub.locale;
  }
  for (const sub of internals.subscribers.values()) {
    if (sub.mode === "counts") return sub.locale;
  }
  return "en";
}

function wantsFullPoll(): boolean {
  for (const sub of internals.subscribers.values()) {
    if (sub.mode === "full") return true;
  }
  return false;
}

function needsNetworkPoll(): boolean {
  for (const sub of internals.subscribers.values()) {
    if (sub.mode === "full" || sub.mode === "counts") return true;
  }
  return false;
}

function fanOutFull(snapshot: InboxSnapshot) {
  const countsFromFull: InboxCountsSnapshot = {
    unreadCounts: snapshot.unreadCounts,
    fetchedAt: snapshot.fetchedAt,
  };
  for (const sub of internals.subscribers.values()) {
    if (sub.mode === "full") {
      sub.onFullSnapshot(snapshot);
    } else if (sub.mode === "listen-only") {
      sub.onCounts(countsFromFull);
    }
  }
}

function fanOutCounts(snapshot: InboxCountsSnapshot) {
  for (const sub of internals.subscribers.values()) {
    if (sub.mode === "counts") {
      sub.onCounts(snapshot);
    }
  }
}

function postBusMessage(message: InboxLiveBusMessage) {
  try {
    internals.channel?.postMessage(message);
  } catch {
    // BroadcastChannel may be unavailable in tests or restricted contexts.
  }
}

function broadcastInboxMutation(message: InboxLiveBusMessage) {
  postBusMessage(message);
}

function handleBusMessage(message: InboxLiveBusMessage) {
  if (message.sourceTabId === localTabId) return;
  sharedGuard = guardAfterMarkRead(sharedGuard, nextRequestId);
  void runPoll("broadcast");
}

function applyFullSnapshot(snapshot: InboxSnapshot, requestId: number) {
  if (!shouldApplyInboxLiveResponse(requestId, sharedGuard)) return;
  sharedGuard = guardAfterAppliedResponse(sharedGuard, requestId);
  lastAcceptedFull = { snapshot, requestId };
  fanOutFull(snapshot);
}

function applyCountsSnapshot(snapshot: InboxCountsSnapshot, requestId: number) {
  if (wantsFullPoll()) return;
  if (!shouldApplyInboxLiveResponse(requestId, sharedGuard)) return;
  sharedGuard = guardAfterAppliedResponse(sharedGuard, requestId);
  lastAcceptedCounts = { snapshot, requestId };
  fanOutCounts(snapshot);
}

function replayToSubscriber(sub: InboxLiveSubscriber): boolean {
  if (
    (sub.mode === "full" || sub.mode === "listen-only") &&
    lastAcceptedFull &&
    isReplayableLocalAcceptedRequest(lastAcceptedFull.requestId, sharedGuard)
  ) {
    if (sub.mode === "full") {
      sub.onFullSnapshot(lastAcceptedFull.snapshot);
    } else {
      sub.onCounts({
        unreadCounts: lastAcceptedFull.snapshot.unreadCounts,
        fetchedAt: lastAcceptedFull.snapshot.fetchedAt,
      });
    }
    return true;
  }
  if (
    sub.mode === "counts" &&
    lastAcceptedCounts &&
    isReplayableLocalAcceptedRequest(lastAcceptedCounts.requestId, sharedGuard)
  ) {
    sub.onCounts(lastAcceptedCounts.snapshot);
    return true;
  }
  return false;
}

async function runPoll(trigger: InboxPollTrigger) {
  if (internals.subscribers.size === 0 || !needsNetworkPoll()) return;

  const visibilityState =
    typeof document === "undefined" ? "visible" : document.visibilityState;

  if (internals.inFlight) {
    if (trigger === "manual") {
      internals.rerunManual = true;
      return;
    }
    if (trigger === "broadcast") {
      internals.rerunBroadcast = true;
      internals.broadcastBypassCooldown = true;
      return;
    }
    if (trigger === "live") {
      internals.rerunLive = true;
      return;
    }
  }

  const now = Date.now();
  const skipBroadcastCooldown =
    trigger === "broadcast" && internals.broadcastBypassCooldown;
  if (skipBroadcastCooldown) {
    internals.broadcastBypassCooldown = false;
  }
  if (
    trigger === "interval" &&
    skipIntervalForLive({
      liveHealthy: internals.liveHealthy,
      lastRunAt: internals.lastSuccessAt,
      now,
    })
  ) {
    return;
  }

  if (
    !shouldRunInboxPoll({
      trigger,
      inFlight: internals.inFlight,
      visibilityState,
      lastSuccessAt: internals.lastSuccessAt,
      lastBroadcastPollAt: internals.lastBroadcastPollAt,
      skipBroadcastCooldown,
      now,
      idlePaused: isUserIdlePaused(now),
    })
  ) {
    return;
  }

  const locale = resolvePollLocale();
  const requestId = nextRequestId++;
  internals.inFlight = true;
  if (trigger === "broadcast") {
    internals.lastBroadcastPollAt = now;
  }
  try {
    if (wantsFullPoll()) {
      const result = await fetchInboxSnapshot(locale);
      if (result.ok) {
        internals.lastSuccessAt = Date.now();
        applyFullSnapshot(result.snapshot, requestId);
      }
    } else {
      const result = await fetchInboxCountsSnapshot(locale);
      if (result.ok) {
        internals.lastSuccessAt = Date.now();
        applyCountsSnapshot(result.snapshot, requestId);
      }
    }
  } finally {
    internals.inFlight = false;
    if (internals.rerunManual) {
      internals.rerunManual = false;
      void runPoll("manual");
    } else if (internals.rerunBroadcast) {
      internals.rerunBroadcast = false;
      void runPoll("broadcast");
    } else if (internals.rerunLive) {
      internals.rerunLive = false;
      void runPoll("live");
    }
  }
}

function ensureTransport() {
  if (typeof window === "undefined") return;
  if (internals.channel === null && typeof BroadcastChannel !== "undefined") {
    internals.channel = new BroadcastChannel(INBOX_LIVE_BROADCAST_CHANNEL);
    internals.channel.onmessage = (event: MessageEvent<InboxLiveBusMessage>) => {
      handleBusMessage(event.data);
    };
  }
}

function queueInboxLiveStreamPoll() {
  if (internals.liveTimer !== null) return;
  internals.liveTimer = setTimeout(() => {
    internals.liveTimer = null;
    void runPoll("live");
  }, liveEventDelayMs());
}

function ensureLive() {
  if (internals.liveUnsubscribe !== null) return;
  internals.liveUnsubscribe = subscribeLive(STAFF_LIVE_STREAM_URL, {
    onHealthChange: (healthy) => {
      internals.liveHealthy = healthy;
    },
    onMessage: (message) => {
      if (!liveMessageHasTopic(message, INBOX_LIVE_TOPICS)) return;
      queueInboxLiveStreamPoll();
    },
  });
}

function teardownLive() {
  internals.liveUnsubscribe?.();
  internals.liveUnsubscribe = null;
  internals.liveHealthy = false;
  if (internals.liveTimer !== null) {
    clearTimeout(internals.liveTimer);
    internals.liveTimer = null;
  }
}

function ensureTimer() {
  ensureLive();
  if (internals.timer !== null) return;
  ensureUserIdleListeners();
  void runPoll("mount");
  internals.timer = setInterval(() => {
    void runPoll("interval");
  }, INBOX_LIVE_POLL_INTERVAL_MS);

  internals.onFocus = () => {
    void runPoll("focus");
  };
  internals.onVisibility = () => {
    if (document.visibilityState === "visible") {
      void runPoll("visible");
    }
  };
  window.addEventListener("focus", internals.onFocus);
  document.addEventListener("visibilitychange", internals.onVisibility);
  if (!internals.unsubscribeIdle) {
    internals.unsubscribeIdle = subscribeUserIdleResume(() => {
      void runPoll("focus");
    });
  }
}

function removeTimerListeners() {
  if (internals.onFocus && typeof window !== "undefined") {
    window.removeEventListener("focus", internals.onFocus);
    internals.onFocus = null;
  }
  if (internals.onVisibility && typeof document !== "undefined") {
    document.removeEventListener("visibilitychange", internals.onVisibility);
    internals.onVisibility = null;
  }
  if (internals.unsubscribeIdle) {
    internals.unsubscribeIdle();
    internals.unsubscribeIdle = null;
  }
}

function teardownTimerIfIdle() {
  if (needsNetworkPoll()) return;
  internals.broadcastBypassCooldown = false;
  teardownLive();
  if (internals.timer !== null) {
    clearInterval(internals.timer);
    internals.timer = null;
  }
  removeTimerListeners();
}

export function getSharedInboxSyncGuard(): InboxSyncGuardState {
  return sharedGuard;
}

/** Test reset — not used in production UI. */
export function resetInboxLiveCoordinatorForTests() {
  sharedGuard = emptyInboxSyncGuard();
  nextRequestId = 1;
  lastAcceptedFull = null;
  lastAcceptedCounts = null;
  internals.subscribers.clear();
  internals.inFlight = false;
  internals.lastSuccessAt = null;
  internals.lastBroadcastPollAt = null;
  internals.rerunManual = false;
  internals.rerunBroadcast = false;
  internals.rerunLive = false;
  internals.broadcastBypassCooldown = false;
  teardownLive();
  if (internals.timer !== null) {
    clearInterval(internals.timer);
    internals.timer = null;
  }
  removeTimerListeners();
  if (internals.channel) {
    internals.channel.close();
    internals.channel = null;
  }
}

export function notifyInboxMarkRead() {
  sharedGuard = guardAfterMarkRead(sharedGuard, nextRequestId);
  broadcastInboxMutation({ type: "mark-read", sourceTabId: localTabId });
  void runPoll("manual");
}

/** Local inbox mutation (call log created/replied, under-review, etc.). */
export function notifyInboxLocalMutation() {
  broadcastInboxMutation({ type: "invalidate", sourceTabId: localTabId });
  void runPoll("manual");
}

export function registerInboxLiveSubscriber(
  input: Omit<InboxLiveSubscriber, "id">
): number {
  const id = ++subscriberIdSeq;
  const sub: InboxLiveSubscriber = { id, ...input };
  internals.subscribers.set(id, sub);
  ensureTransport();
  if (sub.mode !== "listen-only") {
    ensureTimer();
  }

  if (!replayToSubscriber(sub) && sub.mode !== "listen-only") {
    void runPoll("manual");
  }

  return id;
}

export function updateInboxLiveSubscriberMode(id: number, mode: InboxLiveSubscriberMode) {
  const sub = internals.subscribers.get(id);
  if (!sub) return;
  const wasPolling = sub.mode !== "listen-only";
  sub.mode = mode;
  const pollsNow = mode !== "listen-only";
  if (!wasPolling && pollsNow) {
    ensureTimer();
  } else if (wasPolling && !pollsNow && !needsNetworkPoll()) {
    teardownTimerIfIdle();
  }
  if (!replayToSubscriber(sub) && mode === "counts") {
    void runPoll("manual");
  }
}

export function unregisterInboxLiveSubscriber(id: number) {
  internals.subscribers.delete(id);
  if (internals.subscribers.size === 0) {
    internals.broadcastBypassCooldown = false;
  }
  teardownTimerIfIdle();
}

export function requestInboxLivePoll(trigger: InboxPollTrigger = "manual") {
  void runPoll(trigger);
}

/** For tests — stable id when crypto is stubbed. */
export function getInboxLiveLocalTabIdForTests(): string {
  return localTabId;
}

export function handleInboxLiveBusMessageForTests(message: InboxLiveBusMessage) {
  handleBusMessage(message);
}

/** Test-only: same code path as a debounced SSE inbox nudge (never broadcasts). */
export function triggerInboxLiveStreamMessageForTests(message: LiveClientMessage) {
  if (!liveMessageHasTopic(message, INBOX_LIVE_TOPICS)) return;
  queueInboxLiveStreamPoll();
}

/** Test-only: flush a queued SSE poll immediately (skips debounce). */
export function flushInboxLiveStreamPollForTests() {
  if (internals.liveTimer !== null) {
    clearTimeout(internals.liveTimer);
    internals.liveTimer = null;
  }
  void runPoll("live");
}
