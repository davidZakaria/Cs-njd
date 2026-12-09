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
  guardAfterAppliedBusPayload,
  guardAfterAppliedResponse,
  guardAfterMarkRead,
  INBOX_LIVE_BROADCAST_CHANNEL,
  INBOX_LIVE_WINDOW_EVENT,
  shouldApplyInboxBusPayload,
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

let subscriberIdSeq = 0;
let nextRequestId = 1;
let sharedGuard: InboxSyncGuardState = emptyInboxSyncGuard();
let lastFullSnapshot: InboxSnapshot | null = null;
let lastCountsSnapshot: InboxCountsSnapshot | null = null;

type CoordinatorInternals = {
  subscribers: Map<number, InboxLiveSubscriber>;
  inFlight: boolean;
  lastSuccessAt: number | null;
  rerunManual: boolean;
  timer: ReturnType<typeof setInterval> | null;
  channel: BroadcastChannel | null;
  onWindowMessage: ((event: Event) => void) | null;
  onFocus: (() => void) | null;
  onVisibility: (() => void) | null;
  unsubscribeIdle: (() => void) | null;
};

const internals: CoordinatorInternals = {
  subscribers: new Map(),
  inFlight: false,
  lastSuccessAt: null,
  rerunManual: false,
  timer: null,
  channel: null,
  onWindowMessage: null,
  onFocus: null,
  onVisibility: null,
  unsubscribeIdle: null,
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
  lastFullSnapshot = snapshot;
  lastCountsSnapshot = {
    unreadCounts: snapshot.unreadCounts,
    fetchedAt: snapshot.fetchedAt,
  };
  for (const sub of internals.subscribers.values()) {
    if (sub.mode === "full") {
      sub.onFullSnapshot(snapshot);
    } else {
      sub.onCounts(lastCountsSnapshot);
    }
  }
}

function fanOutCounts(snapshot: InboxCountsSnapshot) {
  lastCountsSnapshot = snapshot;
  for (const sub of internals.subscribers.values()) {
    if (sub.mode !== "full") {
      sub.onCounts(snapshot);
    }
  }
}

function postBusSnapshot(message: InboxLiveBusMessage) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(INBOX_LIVE_WINDOW_EVENT, { detail: message })
    );
  }
  try {
    internals.channel?.postMessage(message);
  } catch {
    // BroadcastChannel may be unavailable in tests or restricted contexts.
  }
}

function postBusMarkRead() {
  try {
    internals.channel?.postMessage({ type: "mark-read" } satisfies InboxLiveBusMessage);
  } catch {
    // ignore
  }
}

function handleBusMessage(message: InboxLiveBusMessage) {
  if (message.type === "mark-read") {
    sharedGuard = guardAfterMarkRead(sharedGuard, nextRequestId);
    void runPoll("manual");
    return;
  }
  if (message.type === "poll-now") {
    void runPoll("manual");
    return;
  }
  if (message.type === "full-snapshot") {
    applyFullSnapshot(message.snapshot, { fromBus: true });
    return;
  }
  if (message.type === "counts-snapshot") {
    applyCountsSnapshot(message.snapshot, { fromBus: true });
  }
}

function applyFullSnapshot(
  snapshot: InboxSnapshot,
  options?: { fromBus?: boolean; requestId?: number }
) {
  if (options?.fromBus) {
    if (!shouldApplyInboxBusPayload(snapshot, sharedGuard)) return;
    sharedGuard = guardAfterAppliedBusPayload(sharedGuard, snapshot.fetchedAt);
  } else {
    const requestId = options?.requestId;
    if (requestId === undefined) return;
    if (!shouldApplyInboxLiveResponse(requestId, sharedGuard)) return;
    sharedGuard = guardAfterAppliedResponse(
      sharedGuard,
      requestId,
      snapshot.fetchedAt
    );
  }
  fanOutFull(snapshot);
  if (!options?.fromBus) {
    postBusSnapshot({ type: "full-snapshot", snapshot });
  }
}

function applyCountsSnapshot(
  snapshot: InboxCountsSnapshot,
  options?: { fromBus?: boolean; requestId?: number }
) {
  if (wantsFullPoll() && !options?.fromBus) return;
  if (options?.fromBus) {
    if (!shouldApplyInboxBusPayload(snapshot, sharedGuard)) return;
    sharedGuard = guardAfterAppliedBusPayload(sharedGuard, snapshot.fetchedAt);
  } else {
    const requestId = options?.requestId;
    if (requestId === undefined) return;
    if (!shouldApplyInboxLiveResponse(requestId, sharedGuard)) return;
    sharedGuard = guardAfterAppliedResponse(
      sharedGuard,
      requestId,
      snapshot.fetchedAt
    );
  }
  fanOutCounts(snapshot);
  if (!options?.fromBus) {
    postBusSnapshot({ type: "counts-snapshot", snapshot });
  }
}

async function runPoll(trigger: InboxPollTrigger) {
  if (internals.subscribers.size === 0 || !needsNetworkPoll()) return;

  const visibilityState =
    typeof document === "undefined" ? "visible" : document.visibilityState;

  if (trigger === "manual" && internals.inFlight) {
    internals.rerunManual = true;
    return;
  }

  const now = Date.now();
  if (
    !shouldRunInboxPoll({
      trigger,
      inFlight: internals.inFlight,
      visibilityState,
      lastSuccessAt: internals.lastSuccessAt,
      now,
      idlePaused: isUserIdlePaused(now),
    })
  ) {
    return;
  }

  const locale = resolvePollLocale();
  const requestId = nextRequestId++;
  internals.inFlight = true;
  try {
    if (wantsFullPoll()) {
      const result = await fetchInboxSnapshot(locale);
      if (result.ok) {
        internals.lastSuccessAt = Date.now();
        applyFullSnapshot(result.snapshot, { requestId });
      }
    } else {
      const result = await fetchInboxCountsSnapshot(locale);
      if (result.ok) {
        internals.lastSuccessAt = Date.now();
        applyCountsSnapshot(result.snapshot, { requestId });
      }
    }
  } finally {
    internals.inFlight = false;
    if (internals.rerunManual) {
      internals.rerunManual = false;
      void runPoll("manual");
    }
  }
}

function ensureTransport() {
  if (typeof window === "undefined") return;
  if (!internals.onWindowMessage) {
    internals.onWindowMessage = (event: Event) => {
      const detail = (event as CustomEvent<InboxLiveBusMessage>).detail;
      if (detail) handleBusMessage(detail);
    };
    window.addEventListener(INBOX_LIVE_WINDOW_EVENT, internals.onWindowMessage);
  }
  if (internals.channel === null && typeof BroadcastChannel !== "undefined") {
    internals.channel = new BroadcastChannel(INBOX_LIVE_BROADCAST_CHANNEL);
    internals.channel.onmessage = (event: MessageEvent<InboxLiveBusMessage>) => {
      handleBusMessage(event.data);
    };
  }
}

function ensureTimer() {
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
  lastFullSnapshot = null;
  lastCountsSnapshot = null;
  internals.subscribers.clear();
  internals.inFlight = false;
  internals.lastSuccessAt = null;
  internals.rerunManual = false;
  if (internals.timer !== null) {
    clearInterval(internals.timer);
    internals.timer = null;
  }
  removeTimerListeners();
  if (internals.channel) {
    internals.channel.close();
    internals.channel = null;
  }
  if (internals.onWindowMessage && typeof window !== "undefined") {
    window.removeEventListener(
      INBOX_LIVE_WINDOW_EVENT,
      internals.onWindowMessage
    );
    internals.onWindowMessage = null;
  }
}

export function notifyInboxMarkRead() {
  sharedGuard = guardAfterMarkRead(sharedGuard, nextRequestId);
  postBusMarkRead();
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

  if (sub.mode === "full" && lastFullSnapshot) {
    sub.onFullSnapshot(lastFullSnapshot);
  } else if (lastCountsSnapshot) {
    sub.onCounts(lastCountsSnapshot);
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
  if (mode === "full" && lastFullSnapshot) {
    sub.onFullSnapshot(lastFullSnapshot);
  } else if (mode !== "full" && lastCountsSnapshot) {
    sub.onCounts(lastCountsSnapshot);
  }
}

export function unregisterInboxLiveSubscriber(id: number) {
  internals.subscribers.delete(id);
  teardownTimerIfIdle();
}

export function requestInboxLivePoll(trigger: InboxPollTrigger = "manual") {
  void runPoll(trigger);
}
