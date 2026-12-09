import type { Role } from "@prisma/client";

/**
 * Keeps long-lived live streams honest about who is on the other end.
 *
 * Pages and actions re-read the user on every request, but an open SSE stream is checked
 * only when it connects and may stay open up to ~16 minutes. Once a minute, ONE query per
 * app process re-reads the users that have a stream open:
 * - deactivated, deleted or signed out elsewhere (session version bumped) -> the stream
 *   tells the tab ("revoked") and closes;
 * - role changed -> the stream tells the tab to refresh its session ("refresh"), so the
 *   cookie the middleware reads catches up without signing out.
 */

export const LIVE_SESSION_RECHECK_MS = 60_000;

export type LiveSessionSnapshot = {
  userId: string;
  role: Role | string;
  sessionVersion: number | null;
};

export type LiveSessionRow = {
  id: string;
  role: Role | string;
  sessionVersion: number;
  isActive: boolean;
  deletedAt: Date | null;
};

export type LiveSessionChange = "revoked" | "refresh";

/** Compare what a stream was opened with to the user row now. */
export function evaluateLiveSessionChange(
  snapshot: LiveSessionSnapshot,
  row: LiveSessionRow | undefined
): LiveSessionChange | null {
  if (!row || row.deletedAt || !row.isActive) return "revoked";
  if (snapshot.sessionVersion !== null && row.sessionVersion !== snapshot.sessionVersion) {
    return "revoked";
  }
  if (row.role !== snapshot.role) return "refresh";
  return null;
}

type Watcher = {
  snapshot: LiveSessionSnapshot;
  onChange: (change: LiveSessionChange) => void;
};

export type LiveSessionLoader = (userIds: string[]) => Promise<LiveSessionRow[]>;

export class LiveSessionWatch {
  private watchers = new Set<Watcher>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(
    private readonly load: LiveSessionLoader,
    private readonly intervalMs: number = LIVE_SESSION_RECHECK_MS
  ) {}

  get size() {
    return this.watchers.size;
  }

  watch(snapshot: LiveSessionSnapshot, onChange: (change: LiveSessionChange) => void) {
    const watcher: Watcher = { snapshot: { ...snapshot }, onChange };
    this.watchers.add(watcher);
    if (!this.timer) {
      this.timer = setInterval(() => void this.check(), this.intervalMs);
      // Never keep a process alive just for this.
      (this.timer as { unref?: () => void }).unref?.();
    }
    return () => {
      this.watchers.delete(watcher);
      if (this.watchers.size === 0 && this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
    };
  }

  /** One batched read for every watched user. Exposed for tests. */
  async check(): Promise<number> {
    if (this.running || this.watchers.size === 0) return 0;
    this.running = true;
    try {
      const ids = [...new Set([...this.watchers].map((w) => w.snapshot.userId))];
      let rows: LiveSessionRow[];
      try {
        rows = await this.load(ids);
      } catch {
        // Database briefly unavailable: keep streams as they are, try next minute.
        return 0;
      }
      const byId = new Map(rows.map((row) => [row.id, row]));
      let changed = 0;
      for (const watcher of [...this.watchers]) {
        const row = byId.get(watcher.snapshot.userId);
        const change = evaluateLiveSessionChange(watcher.snapshot, row);
        if (!change) continue;
        changed += 1;
        if (change === "refresh" && row) watcher.snapshot.role = row.role;
        try {
          watcher.onChange(change);
        } catch {
          // a broken stream must not stop the others
        }
      }
      return changed;
    } finally {
      this.running = false;
    }
  }
}

const globalForWatch = globalThis as unknown as { njdLiveSessionWatch?: LiveSessionWatch };

export function getLiveSessionWatch(): LiveSessionWatch {
  if (!globalForWatch.njdLiveSessionWatch) {
    globalForWatch.njdLiveSessionWatch = new LiveSessionWatch(async (userIds) => {
      const { basePrisma } = await import("@/lib/prisma");
      return basePrisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, role: true, sessionVersion: true, isActive: true, deletedAt: true },
      });
    });
  }
  return globalForWatch.njdLiveSessionWatch;
}
