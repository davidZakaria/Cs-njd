/**
 * Shared, framework-free rules for real-time "something changed" events.
 *
 * Flow: a Prisma write (lib/prisma/live-change-extension.ts) records a LiveChange →
 * lib/live/live-publish.server.ts sends one small pg_notify per burst → every app process
 * receives it (lib/live/live-hub.server.ts) → each open SSE stream gets only the events its
 * viewer may see (filterLiveChangesForViewer) → the browser re-reads through the existing,
 * already-authorized pages and APIs.
 *
 * Events NEVER carry record data: only a coarse topic and an opaque unit id. No names,
 * phones, emails, national ids or notes, so even a coarse filter cannot leak anything.
 */

export const LIVE_PG_CHANNEL = "njd_live_changes";

/** SSE comment heartbeat. nginx proxy_read_timeout is 60s and Cloudflare idles out at 100s. */
export const LIVE_HEARTBEAT_MS = 25_000;

/** Streams are closed after this long so revoked sessions stop listening; clients reconnect. */
export const LIVE_STREAM_MAX_AGE_MS = 15 * 60_000;

/** Above this many distinct changes in one burst the publisher drops ids and sends one event per topic. */
export const LIVE_MAX_CHANGES_PER_NOTIFY = 40;

/**
 * Per-user changes (notifications, read markers) keep their recipient even in a collapsed
 * burst, so they are never widened to everyone. Above this many recipients they are dropped
 * (those screens catch up on their 60s safety-net poll). 100 × ~45 bytes stays under 8000.
 */
export const LIVE_MAX_RECIPIENTS_PER_NOTIFY = 100;

export type LiveTopic =
  | "ticket"
  | "unit"
  | "client"
  | "request"
  | "notification"
  | "project";

export const LIVE_TOPICS: readonly LiveTopic[] = [
  "ticket",
  "unit",
  "client",
  "request",
  "notification",
  "project",
];

/** One change as published between processes (never sent to browsers as-is). */
export type LiveChange = {
  /** Coarse topic the change belongs to. */
  t: LiveTopic;
  /** Unit id when known (opaque cuid). */
  u?: string;
  /** Project id when known (opaque cuid); used only for server-side scope filtering. */
  p?: string;
  /** Recipient user id for per-user rows (notifications, read markers). Never sent to others. */
  r?: string;
};

export type LiveNotifyPayload = {
  v: 1;
  /** Changes in this burst (deduplicated, at most LIVE_MAX_CHANGES_PER_NOTIFY). */
  e: LiveChange[];
};

/** What a browser receives on the SSE stream. */
export type LiveClientEvent = {
  /** Topic. */
  t: LiveTopic;
  /** Unit id, only when the viewer may know it. */
  u?: string;
};

export type LiveClientMessage = {
  e: LiveClientEvent[];
  /** Re-read everything relevant (the server may have missed events, e.g. after a DB reconnect). */
  all?: true;
};

/**
 * Which Prisma models produce live events, and under which topic. Models not listed here
 * (users, audit/login/backup logs, settings, 2FA requests, document templates and text
 * drafts, audit-event tables) never publish.
 */
export const LIVE_MODEL_TOPICS: Readonly<Record<string, LiveTopic>> = {
  Ticket: "ticket",
  Unit: "unit",
  UnitClient: "unit",
  ContractWorkflow: "unit",
  Finishing: "unit",
  UnitCycle: "unit",
  UnitCycleStage: "unit",
  UnitEngineeringApproval: "unit",
  UnitGeneratedDocument: "unit",
  ArchiveCheckItem: "unit",
  ArchiveCheckGapTask: "unit",
  Client: "client",
  ClientPhone: "client",
  ClientAddress: "client",
  UnitRequest: "request",
  RequestComment: "request",
  RequestAttachment: "request",
  ArchiveFileRequestItem: "request",
  OperationsArchiveFileRequestRead: "request",
  Notification: "notification",
  Project: "project",
};

/** Per-user rows: the change only matters to (and is only sent to) `userId`. */
const RECIPIENT_SCOPED_MODELS = new Set(["Notification", "OperationsArchiveFileRequestRead"]);

export const LIVE_MUTATION_OPERATIONS = new Set([
  "create",
  "createMany",
  "createManyAndReturn",
  "update",
  "updateMany",
  "updateManyAndReturn",
  "upsert",
  "delete",
  "deleteMany",
]);

export function liveTopicForModel(model: string | undefined): LiveTopic | null {
  if (!model) return null;
  return LIVE_MODEL_TOPICS[model] ?? null;
}

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

function safeId(value: unknown): string | undefined {
  return typeof value === "string" && ID_PATTERN.test(value) ? value : undefined;
}

function pickRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * Build the live changes for one Prisma mutation from its args and result. Reads only
 * id-like foreign keys (unitId, projectId, userId); never copies other fields.
 */
export function liveChangesForMutation(input: {
  model: string | undefined;
  operation: string;
  args: unknown;
  result: unknown;
}): LiveChange[] {
  const topic = liveTopicForModel(input.model);
  if (!topic || !LIVE_MUTATION_OPERATIONS.has(input.operation)) return [];
  const model = input.model as string;

  const rows: Record<string, unknown>[] = [];
  if (Array.isArray(input.result)) {
    for (const row of input.result.slice(0, LIVE_MAX_CHANGES_PER_NOTIFY + 1)) {
      const rec = pickRecord(row);
      if (rec) rows.push(rec);
    }
  } else {
    const rec = pickRecord(input.result);
    // Bulk results are `{ count }` only; fall back to the args below.
    if (rec && !("count" in rec && Object.keys(rec).length === 1)) rows.push(rec);
  }

  const args = pickRecord(input.args);
  if (rows.length === 0 && args) {
    const data = args.data;
    if (Array.isArray(data)) {
      for (const row of data.slice(0, LIVE_MAX_CHANGES_PER_NOTIFY + 1)) {
        const rec = pickRecord(row);
        if (rec) rows.push(rec);
      }
    } else {
      const where = pickRecord(args.where);
      const rec = pickRecord(data) ?? pickRecord(args.create);
      rows.push({ ...(where ?? {}), ...(rec ?? {}) });
    }
  }
  if (rows.length === 0) rows.push({});

  const changes: LiveChange[] = [];
  for (const row of rows) {
    const change: LiveChange = { t: topic };
    const unitId = model === "Unit" ? safeId(row.id) : safeId(row.unitId);
    if (unitId) change.u = unitId;
    const projectId = model === "Project" ? safeId(row.id) : safeId(row.projectId);
    if (projectId) change.p = projectId;
    if (RECIPIENT_SCOPED_MODELS.has(model)) {
      const userId = safeId(row.userId);
      // Without a known recipient the change is dropped rather than sent to everyone.
      if (!userId) continue;
      change.r = userId;
    }
    changes.push(change);
  }
  return changes;
}

/** Live changes for notifications just written for these recipients (each goes only to its user). */
export function liveNotificationChanges(userIds: Iterable<string>): LiveChange[] {
  const changes: LiveChange[] = [];
  for (const userId of new Set(userIds)) {
    const r = safeId(userId);
    if (r) changes.push({ t: "notification", r });
  }
  return changes;
}

function changeKey(change: LiveChange): string {
  return `${change.t}|${change.u ?? ""}|${change.p ?? ""}|${change.r ?? ""}`;
}

export function dedupeLiveChanges(changes: LiveChange[]): LiveChange[] {
  const seen = new Map<string, LiveChange>();
  for (const change of changes) {
    const key = changeKey(change);
    if (!seen.has(key)) seen.set(key, change);
  }
  return [...seen.values()];
}

/**
 * Serialize one burst for pg_notify (always well under the 8000-byte NOTIFY limit).
 * A very large burst (imports, bulk updates, a notification fanned out to everyone) is
 * collapsed to one id-less change per topic: viewers just re-read that area.
 */
export function encodeLiveNotifyPayload(changes: LiveChange[]): string {
  let unique = dedupeLiveChanges(changes);
  if (unique.length > LIVE_MAX_CHANGES_PER_NOTIFY) {
    const shared = unique.filter((change) => change.r === undefined);
    const perUser = dedupeLiveChanges(
      unique
        .filter((change) => change.r !== undefined)
        .map((change) => ({ t: change.t, r: change.r }))
    );
    unique = [
      ...dedupeLiveChanges(shared.map((change) => ({ t: change.t }))),
      ...(perUser.length <= LIVE_MAX_RECIPIENTS_PER_NOTIFY ? perUser : []),
    ];
  }
  const payload: LiveNotifyPayload = { v: 1, e: unique };
  return JSON.stringify(payload);
}

/** Parse and validate a NOTIFY payload; anything unexpected is ignored (returns null). */
export function decodeLiveNotifyPayload(raw: string | undefined): LiveNotifyPayload | null {
  if (!raw || raw.length > 8000) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  const rec = pickRecord(parsed);
  if (!rec || rec.v !== 1 || !Array.isArray(rec.e)) return null;
  const changes: LiveChange[] = [];
  for (const item of rec.e.slice(
    0,
    LIVE_MAX_CHANGES_PER_NOTIFY + LIVE_MAX_RECIPIENTS_PER_NOTIFY + LIVE_TOPICS.length
  )) {
    const row = pickRecord(item);
    if (!row) continue;
    const topic = row.t;
    if (typeof topic !== "string" || !(LIVE_TOPICS as readonly string[]).includes(topic)) {
      continue;
    }
    const change: LiveChange = { t: topic as LiveTopic };
    const u = safeId(row.u);
    const p = safeId(row.p);
    const r = safeId(row.r);
    if (u) change.u = u;
    if (p) change.p = p;
    if (r) change.r = r;
    changes.push(change);
  }
  return { v: 1, e: changes };
}

/* ---------------------------------------------------------------------------------- */
/* Per-viewer filtering                                                                */
/* ---------------------------------------------------------------------------------- */

export type LiveViewer =
  | { kind: "tv" }
  | {
      kind: "staff";
      userId: string;
      /** Set for community management: only these projects' unit events are delivered. */
      projectScope: ReadonlySet<string> | null;
    };

/** The TV wall only shows ticket and request counters. */
const TV_TOPICS = new Set<LiveTopic>(["ticket", "request"]);

/**
 * Decide what one viewer receives for a burst. Returns null when nothing is relevant.
 * - Per-user rows go only to their recipient.
 * - Community management never hears about units outside its projects; a change whose
 *   project is unknown is delivered without its unit id.
 * - The TV gets topics only, no ids.
 */
export function filterLiveChangesForViewer(
  payload: LiveNotifyPayload,
  viewer: LiveViewer
): LiveClientMessage | null {
  const out: LiveClientEvent[] = [];
  const seen = new Set<string>();
  const push = (event: LiveClientEvent) => {
    const key = `${event.t}|${event.u ?? ""}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(event);
  };

  for (const change of payload.e) {
    if (viewer.kind === "tv") {
      if (TV_TOPICS.has(change.t) && !change.r) push({ t: change.t });
      continue;
    }
    if (change.r !== undefined && change.r !== viewer.userId) continue;
    if (viewer.projectScope) {
      if (change.p !== undefined) {
        if (!viewer.projectScope.has(change.p)) continue;
        push(change.u ? { t: change.t, u: change.u } : { t: change.t });
      } else {
        push({ t: change.t });
      }
      continue;
    }
    push(change.u ? { t: change.t, u: change.u } : { t: change.t });
  }
  return out.length > 0 ? { e: out } : null;
}

/** SSE wire format for one message. */
export function formatSseMessage(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}
