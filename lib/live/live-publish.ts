import { AsyncLocalStorage } from "async_hooks";

import { encodeLiveNotifyPayload, type LiveChange } from "@/lib/live/live-events";

/**
 * Collects live changes from Prisma writes and sends them to Postgres as one small
 * pg_notify per burst. Used by every process that imports lib/prisma (the two app
 * instances and the backup/cron worker), so a change made anywhere reaches every screen.
 *
 * - Writes outside a transaction are sent ~30ms after they finish (bursts are merged, and
 *   a process sends at most one notify every 250ms).
 * - Writes inside `prisma.$transaction(async (tx) => …)` are held until the transaction
 *   commits and dropped if it rolls back, so a screen never re-reads before the data is
 *   there.
 * - Publishing can never break a write: errors are swallowed and logged (rate-limited).
 * - Kill switch: LIVE_UPDATES_DISABLED=1 turns publishing (and the stream) off.
 */

export const LIVE_PUBLISH_DELAY_MS = 30;

/** At most one notify per process this often, so bulk writes (imports) stay a trickle. */
export const LIVE_PUBLISH_MIN_INTERVAL_MS = 250;

/** Fallback hold for a write we can see is in a transaction we could not track. */
export const LIVE_UNTRACKED_TX_DELAY_MS = 1_500;

export type LiveSend = (payload: string) => Promise<unknown>;

type TxStore = { pending: LiveChange[] };

export const liveTxContext = new AsyncLocalStorage<TxStore>();

export function liveUpdatesDisabled(): boolean {
  return process.env.LIVE_UPDATES_DISABLED === "1";
}

export type LivePublisher = {
  /** Record changes from a finished write (held until commit when inside a transaction). */
  record: (changes: LiveChange[], options?: { untrackedTransaction?: boolean }) => void;
  /** Run an interactive transaction so its changes are published only after commit. */
  runInTransaction: <T>(fn: () => Promise<T>) => Promise<T>;
  /** Send everything queued now (tests, shutdown). */
  flush: () => Promise<void>;
};

export function createLivePublisher(options: {
  send: LiveSend;
  delayMs?: number;
  minIntervalMs?: number;
  untrackedTxDelayMs?: number;
  isDisabled?: () => boolean;
  onError?: (error: unknown) => void;
}): LivePublisher {
  const delayMs = options.delayMs ?? LIVE_PUBLISH_DELAY_MS;
  const minIntervalMs = options.minIntervalMs ?? LIVE_PUBLISH_MIN_INTERVAL_MS;
  let lastSentAt = Number.NEGATIVE_INFINITY;
  const untrackedTxDelayMs = options.untrackedTxDelayMs ?? LIVE_UNTRACKED_TX_DELAY_MS;
  const isDisabled = options.isDisabled ?? liveUpdatesDisabled;
  let queue: LiveChange[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;

  const sendQueued = async () => {
    timer = null;
    if (queue.length === 0) return;
    const batch = queue;
    queue = [];
    lastSentAt = Date.now();
    try {
      await options.send(encodeLiveNotifyPayload(batch));
    } catch (error) {
      options.onError?.(error);
    }
  };

  const enqueue = (changes: LiveChange[], wait: number) => {
    if (changes.length === 0 || isDisabled()) return;
    if (wait > delayMs) {
      const held = setTimeout(() => enqueue(changes, delayMs), wait);
      held.unref?.();
      return;
    }
    queue.push(...changes);
    if (timer === null) {
      const throttle = Math.max(0, lastSentAt + minIntervalMs - Date.now());
      timer = setTimeout(() => void sendQueued(), Math.max(wait, throttle));
      timer.unref?.();
    }
  };

  return {
    record(changes, recordOptions) {
      if (changes.length === 0) return;
      const store = liveTxContext.getStore();
      if (store) {
        store.pending.push(...changes);
        return;
      }
      enqueue(changes, recordOptions?.untrackedTransaction ? untrackedTxDelayMs : delayMs);
    },
    async runInTransaction(fn) {
      if (liveTxContext.getStore()) return fn();
      const store: TxStore = { pending: [] };
      const result = await liveTxContext.run(store, fn);
      enqueue(store.pending, delayMs);
      return result;
    },
    async flush() {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      await sendQueued();
    },
  };
}

let lastErrorLogAt = 0;

/** Log publish failures at most once a minute; never includes the payload. */
export function logLivePublishError(error: unknown) {
  const now = Date.now();
  if (now - lastErrorLogAt < 60_000) return;
  lastErrorLogAt = now;
  const message = error instanceof Error ? error.message : String(error);
  console.warn(`[live] publish failed: ${message}`);
}

/* ---------------------------------------------------------------------------------- */
/* Process-wide publisher                                                              */
/* ---------------------------------------------------------------------------------- */

let defaultSend: LiveSend | null = null;

/** Wired once by lib/prisma.ts (pg_notify through the base Prisma client). */
export function setDefaultLiveSend(send: LiveSend) {
  defaultSend = send;
}

/** The publisher used by the Prisma live layer and by publishLiveChange(). */
export const livePublisher = createLivePublisher({
  send: (payload) => (defaultSend ? defaultSend(payload) : Promise.resolve()),
  onError: logLivePublishError,
});

/**
 * For writes made with `basePrisma` (which skips the Prisma live layer, e.g. notifications):
 * tell open screens what changed. Best-effort; never throws.
 */
export function publishLiveChange(changes: LiveChange[]) {
  try {
    livePublisher.record(changes);
  } catch {
    // Live updates are best-effort.
  }
}
