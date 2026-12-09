import {
  fetchInboxCountsSnapshot,
  fetchInboxSnapshot,
  INBOX_LIVE_POLL_INTERVAL_MS,
  shouldRunInboxPoll,
  type InboxPollTrigger,
} from "@/lib/notifications/inbox-live-poll";
import type { InboxSnapshot } from "@/lib/notifications/inbox-read";
import {
  guardAfterAppliedPayload,
  guardAfterMarkRead,
  INBOX_LIVE_BROADCAST_CHANNEL,
  INBOX_LIVE_WINDOW_EVENT,
  mergeSharedInboxGuard,
  shouldApplyInboxLivePayload,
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
let sharedGuard: InboxSyncGuardState = emptyInboxSyncGuard();
let lastFullSnapshot: InboxSnapshot | null = null;
let lastCountsSnapshot: InboxCountsSnapshot | null = null;

type CoordinatorInternals = {
  subscribers: Map<number, InboxLiveSubscriber>;
  inFlight: boolean;
  lastSuccessAt: number | null;
  rerunManual: boolean;
  timer: ReturnType<typeof setInterval> | null;
  listenerCount: number;
  channel: BroadcastChannel | null;
  onWindowMessage: ((event: Event) => void) | null;
};

const internals: CoordinatorInternals = {
  subscribers: new Map(),
  inFlight: false,
  lastSuccessAt: null,
  rerunManual: false,
  timer: null,
  listenerCount: 0,
  channel: null,
  onWindowMessage: null,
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

function postBus(message: InboxLiveBusMessage) {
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

function handleBusMessage(message: InboxLiveBusMessage) {
  if (message.type === "mark-read") {
    sharedGuard = guardAfterMarkRead(sharedGuard, message.atMs);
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
  options?: { fromBus?: boolean }
) {
  if (!shouldApplyInboxLivePayload(snapshot, sharedGuard)) return;
  sharedGuard = guardAfterAppliedPayload(sharedGuard, snapshot.fetchedAt);
  fanOutFull(snapshot);
  if (!options?.fromBus) {
    postBus({ type: "full-snapshot", snapshot });
  }
}

function applyCountsSnapshot(
  snapshot: InboxCountsSnapshot,
  options?: { fromBus?: boolean }
) {
  if (wantsFullPoll()) return;
  if (!shouldApplyInboxLivePayload(snapshot, sharedGuard)) return;
  sharedGuard = guardAfterAppliedPayload(sharedGuard, snapshot.fetchedAt);
  fanOutCounts(snapshot);
  if (!options?.fromBus) {
    postBus({ type: "counts-snapshot", snapshot });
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

  if (
    !shouldRunInboxPoll({
      trigger,
      inFlight: internals.inFlight,
      visibilityState,
      lastSuccessAt: internals.lastSuccessAt,
      now: Date.now(),
    })
  ) {
    return;
  }

  const locale = resolvePollLocale();
  internals.inFlight = true;
  try {
    if (wantsFullPoll()) {
      const result = await fetchInboxSnapshot(locale);
      if (result.ok) {
        internals.lastSuccessAt = Date.now();
        applyFullSnapshot(result.snapshot);
      }
    } else {
      const result = await fetchInboxCountsSnapshot(locale);
      if (result.ok) {
        internals.lastSuccessAt = Date.now();
        applyCountsSnapshot(result.snapshot);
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
  void runPoll("mount");
  internals.timer = setInterval(() => {
    void runPoll("interval");
  }, INBOX_LIVE_POLL_INTERVAL_MS);

  const onFocus = () => {
    void runPoll("focus");
  };
  const onVisibility = () => {
    if (document.visibilityState === "visible") {
      void runPoll("visible");
    }
  };
  window.addEventListener("focus", onFocus);
  document.addEventListener("visibilitychange", onVisibility);
}

function teardownTimerIfIdle() {
  if (needsNetworkPoll()) return;
  if (internals.timer !== null) {
    clearInterval(internals.timer);
    internals.timer = null;
  }
}

export function getSharedInboxSyncGuard(): InboxSyncGuardState {
  return sharedGuard;
}

/** Test reset — not used in production UI. */
export function resetInboxLiveCoordinatorForTests() {
  sharedGuard = emptyInboxSyncGuard();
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

export function notifyInboxMarkRead(atMs: number = Date.now()) {
  sharedGuard = guardAfterMarkRead(sharedGuard, atMs);
  postBus({ type: "mark-read", atMs });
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
    if (shouldApplyInboxLivePayload(lastFullSnapshot, sharedGuard)) {
      sub.onFullSnapshot(lastFullSnapshot);
    }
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

export function mergeInboxSyncGuardFromRemote(remote: InboxSyncGuardState) {
  sharedGuard = mergeSharedInboxGuard(sharedGuard, remote);
}
