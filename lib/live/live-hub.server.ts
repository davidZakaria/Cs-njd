import { Client, type Notification } from "pg";

import {
  decodeLiveNotifyPayload,
  LIVE_PG_CHANNEL,
  type LiveNotifyPayload,
} from "@/lib/live/live-events";

/**
 * One Postgres LISTEN connection per app process (outside the Prisma pool), shared by
 * every open SSE stream in that process. Started on the first stream, kept open after.
 *
 * If the connection drops it reconnects with backoff, and on every reconnect it tells
 * subscribers to re-read once ("resync"), because changes made while it was down were
 * not heard.
 */

export type LiveHubMessage =
  | { kind: "changes"; payload: LiveNotifyPayload }
  | { kind: "resync" }
  | { kind: "status"; listening: boolean };

export type LiveHubSubscriber = {
  /** Needs `p` (project id) filled in on unit changes for project-scoped filtering. */
  needsProjects: boolean;
  onMessage: (message: LiveHubMessage) => void;
};

type ProjectLookup = (unitIds: string[]) => Promise<Map<string, string>>;

const RECONNECT_MIN_MS = 1_000;
const RECONNECT_MAX_MS = 30_000;
const PROJECT_CACHE_MAX = 5_000;
const PROJECT_CACHE_TTL_MS = 10 * 60_000;

export function liveListenerConnectionString(databaseUrl: string): string {
  // Prisma-only params (schema, connection_limit, pgbouncer, …) mean nothing to `pg`.
  const url = new URL(databaseUrl);
  for (const key of [...url.searchParams.keys()]) {
    if (key !== "sslmode") url.searchParams.delete(key);
  }
  return url.toString();
}

export class LiveHub {
  private subscribers = new Set<LiveHubSubscriber>();
  private client: Client | null = null;
  private connecting = false;
  private listening = false;
  private reconnectDelay = RECONNECT_MIN_MS;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private hasConnectedBefore = false;
  private projectCache = new Map<string, { projectId: string; at: number }>();

  constructor(
    private readonly options: {
      connectionString: () => string | undefined;
      lookupProjects: ProjectLookup;
      createClient?: (connectionString: string) => Client;
    }
  ) {}

  get isListening(): boolean {
    return this.listening;
  }

  get subscriberCount(): number {
    return this.subscribers.size;
  }

  subscribe(subscriber: LiveHubSubscriber): () => void {
    this.subscribers.add(subscriber);
    void this.ensureStarted();
    return () => {
      this.subscribers.delete(subscriber);
    };
  }

  private broadcast(message: LiveHubMessage, onlyNeedingProjects?: boolean) {
    for (const subscriber of [...this.subscribers]) {
      if (onlyNeedingProjects !== undefined && subscriber.needsProjects !== onlyNeedingProjects) {
        continue;
      }
      try {
        subscriber.onMessage(message);
      } catch {
        // One broken stream must not stop the others.
      }
    }
  }

  private setListening(listening: boolean) {
    if (this.listening === listening) return;
    this.listening = listening;
    this.broadcast({ kind: "status", listening });
  }

  private async ensureStarted() {
    if (this.client || this.connecting || this.reconnectTimer) return;
    const connectionString = this.options.connectionString();
    if (!connectionString) return;
    this.connecting = true;
    const client = this.options.createClient
      ? this.options.createClient(connectionString)
      : new Client({
          connectionString: liveListenerConnectionString(connectionString),
          application_name: "njd-crm-live",
          keepAlive: true,
        });
    const onDown = () => this.handleDown(client);
    client.on("error", onDown);
    client.on("end", onDown);
    client.on("notification", (message) => void this.handleNotification(message));
    try {
      await client.connect();
      await client.query(`LISTEN ${LIVE_PG_CHANNEL}`);
      this.client = client;
      this.reconnectDelay = RECONNECT_MIN_MS;
      this.setListening(true);
      // After a drop, anything that changed while we were not listening was missed:
      // ask every open screen to re-read once. (Not on the very first connect.)
      if (this.hasConnectedBefore) this.broadcast({ kind: "resync" });
      this.hasConnectedBefore = true;
    } catch (error) {
      console.warn(
        `[live] listener connect failed: ${error instanceof Error ? error.message : String(error)}`
      );
      client.removeAllListeners();
      client.on("error", () => undefined);
      void client.end().catch(() => undefined);
      this.scheduleReconnect();
    } finally {
      this.connecting = false;
    }
  }

  private handleDown(client: Client) {
    if (this.client !== client) return;
    this.client = null;
    client.removeAllListeners();
    client.on("error", () => undefined);
    void client.end().catch(() => undefined);
    this.setListening(false);
    this.scheduleReconnect();
  }

  private scheduleReconnect() {
    if (this.reconnectTimer) return;
    const delay = this.reconnectDelay;
    this.reconnectDelay = Math.min(this.reconnectDelay * 2, RECONNECT_MAX_MS);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.ensureStarted();
    }, delay);
    this.reconnectTimer.unref?.();
  }

  private async handleNotification(message: Notification) {
    if (message.channel !== LIVE_PG_CHANNEL) return;
    const payload = decodeLiveNotifyPayload(message.payload);
    if (!payload || payload.e.length === 0) return;

    const scoped = [...this.subscribers].some((s) => s.needsProjects);
    const unscoped = [...this.subscribers].some((s) => !s.needsProjects);
    if (unscoped) this.broadcast({ kind: "changes", payload }, false);
    if (scoped) {
      const enriched = await this.withProjects(payload);
      this.broadcast({ kind: "changes", payload: enriched }, true);
    }
  }

  /** Fill in the project of unit-scoped changes (cached; unknown stays unknown). */
  private async withProjects(payload: LiveNotifyPayload): Promise<LiveNotifyPayload> {
    const now = Date.now();
    const missing = new Set<string>();
    for (const change of payload.e) {
      if (change.u && !change.p) {
        const cached = this.projectCache.get(change.u);
        if (!cached || now - cached.at > PROJECT_CACHE_TTL_MS) missing.add(change.u);
      }
    }
    if (missing.size > 0) {
      try {
        const found = await this.options.lookupProjects([...missing]);
        for (const [unitId, projectId] of found) {
          if (this.projectCache.size >= PROJECT_CACHE_MAX) this.projectCache.clear();
          this.projectCache.set(unitId, { projectId, at: now });
        }
      } catch {
        // Unknown project: the change is delivered without its unit id (see filter).
      }
    }
    return {
      ...payload,
      e: payload.e.map((change) => {
        if (!change.u || change.p) return change;
        const cached = this.projectCache.get(change.u);
        return cached ? { ...change, p: cached.projectId } : change;
      }),
    };
  }
}

const globalForLiveHub = globalThis as unknown as { njdLiveHub?: LiveHub };

export function getLiveHub(): LiveHub {
  if (!globalForLiveHub.njdLiveHub) {
    globalForLiveHub.njdLiveHub = new LiveHub({
      connectionString: () => process.env.DATABASE_URL,
      lookupProjects: async (unitIds) => {
        const { prisma } = await import("@/lib/prisma");
        const units = await prisma.unit.findMany({
          where: { id: { in: unitIds } },
          select: { id: true, projectId: true },
        });
        return new Map(units.map((unit) => [unit.id, unit.projectId]));
      },
    });
  }
  return globalForLiveHub.njdLiveHub;
}
