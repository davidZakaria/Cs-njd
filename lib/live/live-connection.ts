/**
 * One EventSource per stream URL per tab, shared by every subscriber in that tab
 * (page refresh, inbox, bell, badges). Reconnects with backoff, closes while the tab has
 * been hidden for a while, and reports "healthy" only while the server confirms it is
 * listening for database changes, so polling can fall back to its normal pace otherwise.
 *
 * Safe to import anywhere: without EventSource (server, tests) it does nothing.
 */
import type { LiveClientMessage } from "@/lib/live/live-events";
import {
  LIVE_HIDDEN_DISCONNECT_MS,
  liveReconnectDelayMs,
  parseLiveClientMessage,
} from "@/lib/live/live-client";
import { reportServerVersion } from "@/lib/app-version/version-client";
import { dispatchSessionSync, parseSessionSyncMessage } from "@/lib/auth/session-sync-client";

export type LiveSubscriber = {
  onMessage?: (message: LiveClientMessage) => void;
  onHealthChange?: (healthy: boolean) => void;
};

type Connection = {
  url: string;
  source: EventSource | null;
  subscribers: Set<LiveSubscriber>;
  healthy: boolean;
  attempt: number;
  retryTimer: ReturnType<typeof setTimeout> | null;
  hiddenTimer: ReturnType<typeof setTimeout> | null;
  idleTimer: ReturnType<typeof setTimeout> | null;
  onVisibility: () => void;
  onOnline: () => void;
};

const connections = new Map<string, Connection>();

/** Keep the stream through quick unsubscribe/subscribe cycles (page navigation). */
const IDLE_TEARDOWN_MS = 3_000;

function supported(): boolean {
  return typeof window !== "undefined" && typeof window.EventSource !== "undefined";
}

function setHealthy(conn: Connection, healthy: boolean) {
  if (conn.healthy === healthy) return;
  conn.healthy = healthy;
  for (const sub of [...conn.subscribers]) sub.onHealthChange?.(healthy);
}

function closeSource(conn: Connection) {
  if (conn.source) {
    conn.source.close();
    conn.source = null;
  }
  setHealthy(conn, false);
}

function scheduleReconnect(conn: Connection) {
  if (conn.retryTimer || conn.subscribers.size === 0) return;
  const delay = liveReconnectDelayMs(conn.attempt);
  conn.attempt += 1;
  conn.retryTimer = setTimeout(() => {
    conn.retryTimer = null;
    open(conn);
  }, delay);
}

function open(conn: Connection) {
  if (conn.source || conn.subscribers.size === 0) return;
  if (document.visibilityState === "hidden" && conn.attempt > 0) {
    // Hidden and already failing: wait until the tab is shown again.
    return;
  }
  const source = new EventSource(conn.url, { withCredentials: true });
  conn.source = source;

  const onState = (event: MessageEvent<string>) => {
    try {
      const data = JSON.parse(event.data) as { listening?: boolean; v?: unknown };
      if (typeof data.v === "string") reportServerVersion(data.v);
      if (data.listening === true) conn.attempt = 0;
      setHealthy(conn, data.listening === true);
    } catch {
      setHealthy(conn, false);
    }
  };
  source.addEventListener("ready", onState as EventListener);
  source.addEventListener("status", onState as EventListener);
  source.addEventListener("change", ((event: MessageEvent<string>) => {
    const message = parseLiveClientMessage(event.data);
    if (!message) return;
    for (const sub of [...conn.subscribers]) {
      try {
        sub.onMessage?.(message);
      } catch {
        // a broken subscriber must not stop the others
      }
    }
  }) as EventListener);
  source.addEventListener("session", ((event: MessageEvent<string>) => {
    const kind = parseSessionSyncMessage(event.data);
    if (kind) dispatchSessionSync(kind);
  }) as EventListener);
  source.onerror = () => {
    // Take over from the browser's fixed 5s retry: close and reconnect with backoff.
    closeSource(conn);
    scheduleReconnect(conn);
  };
}

function ensureConnection(url: string): Connection {
  const existing = connections.get(url);
  if (existing) return existing;
  const conn: Connection = {
    url,
    source: null,
    subscribers: new Set(),
    healthy: false,
    attempt: 0,
    retryTimer: null,
    hiddenTimer: null,
    idleTimer: null,
    onVisibility: () => {
      if (document.visibilityState === "hidden") {
        if (conn.hiddenTimer === null) {
          conn.hiddenTimer = setTimeout(() => {
            conn.hiddenTimer = null;
            closeSource(conn);
          }, LIVE_HIDDEN_DISCONNECT_MS);
        }
        return;
      }
      if (conn.hiddenTimer !== null) {
        clearTimeout(conn.hiddenTimer);
        conn.hiddenTimer = null;
      }
      if (!conn.source && !conn.retryTimer) {
        conn.attempt = 0;
        open(conn);
      }
    },
    onOnline: () => {
      if (!conn.source) {
        if (conn.retryTimer) {
          clearTimeout(conn.retryTimer);
          conn.retryTimer = null;
        }
        conn.attempt = 0;
        open(conn);
      }
    },
  };
  connections.set(url, conn);
  document.addEventListener("visibilitychange", conn.onVisibility);
  window.addEventListener("online", conn.onOnline);
  return conn;
}

function teardown(conn: Connection) {
  closeSource(conn);
  if (conn.retryTimer) clearTimeout(conn.retryTimer);
  if (conn.hiddenTimer) clearTimeout(conn.hiddenTimer);
  if (conn.idleTimer) clearTimeout(conn.idleTimer);
  document.removeEventListener("visibilitychange", conn.onVisibility);
  window.removeEventListener("online", conn.onOnline);
  connections.delete(conn.url);
}

/** Subscribe to a live stream; returns an unsubscribe function. */
export function subscribeLive(url: string, subscriber: LiveSubscriber): () => void {
  if (!supported()) return () => undefined;
  const conn = ensureConnection(url);
  if (conn.idleTimer) {
    clearTimeout(conn.idleTimer);
    conn.idleTimer = null;
  }
  conn.subscribers.add(subscriber);
  open(conn);
  if (conn.healthy) subscriber.onHealthChange?.(true);
  return () => {
    conn.subscribers.delete(subscriber);
    if (conn.subscribers.size === 0 && conn.idleTimer === null) {
      conn.idleTimer = setTimeout(() => {
        conn.idleTimer = null;
        if (conn.subscribers.size === 0) teardown(conn);
      }, IDLE_TEARDOWN_MS);
    }
  };
}

export function isLiveHealthy(url: string): boolean {
  return connections.get(url)?.healthy ?? false;
}
