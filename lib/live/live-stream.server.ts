import {
  filterLiveChangesForViewer,
  formatSseMessage,
  LIVE_HEARTBEAT_MS,
  LIVE_STREAM_MAX_AGE_MS,
  type LiveViewer,
} from "@/lib/live/live-events";
import type { LiveHub } from "@/lib/live/live-hub.server";
import { APP_VERSION } from "@/lib/app-version/app-version";
import type {
  LiveSessionSnapshot,
  LiveSessionWatch,
} from "@/lib/live/live-session-watch.server";

/** Per process. ~29 staff with a few tabs each stay far below these. */
export const LIVE_MAX_STREAMS_PER_PROCESS = 300;
export const LIVE_MAX_STREAMS_PER_USER = 12;

export const LIVE_STREAM_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  // no-transform: neither Next's gzip nor Cloudflare may buffer/compress the stream.
  "Cache-Control": "private, no-cache, no-store, no-transform, max-age=0",
  // Tells nginx not to buffer this response (proxy_buffering stays on for everything else).
  "X-Accel-Buffering": "no",
} as const;

const openStreams = new Map<string, number>();
let totalStreams = 0;

export function liveStreamCounts() {
  return { total: totalStreams, users: openStreams.size };
}

function viewerKey(viewer: LiveViewer): string {
  return viewer.kind === "tv" ? "tv" : viewer.userId;
}

export function createLiveStreamResponse(input: {
  hub: LiveHub;
  viewer: LiveViewer;
  signal: AbortSignal;
  /** Staff streams: re-check the user once a minute (lib/live/live-session-watch.server.ts). */
  sessionWatch?: { watch: LiveSessionWatch; snapshot: LiveSessionSnapshot };
  heartbeatMs?: number;
  maxAgeMs?: number;
}): Response {
  const key = viewerKey(input.viewer);
  const perUser = openStreams.get(key) ?? 0;
  if (totalStreams >= LIVE_MAX_STREAMS_PER_PROCESS || perUser >= LIVE_MAX_STREAMS_PER_USER) {
    return new Response(null, {
      status: 429,
      headers: { "Retry-After": "30", "Cache-Control": "no-store" },
    });
  }

  const heartbeatMs = input.heartbeatMs ?? LIVE_HEARTBEAT_MS;
  // Spread reconnects so a deploy does not bring every screen back in the same second.
  const maxAgeMs =
    (input.maxAgeMs ?? LIVE_STREAM_MAX_AGE_MS) + Math.floor(Math.random() * 60_000);
  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      totalStreams += 1;
      openStreams.set(key, (openStreams.get(key) ?? 0) + 1);
      let closed = false;

      const write = (text: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          stop();
        }
      };

      const unsubscribe = input.hub.subscribe({
        needsProjects: input.viewer.kind === "staff" && input.viewer.projectScope !== null,
        onMessage(message) {
          if (message.kind === "status") {
            write(formatSseMessage("status", { listening: message.listening }));
            return;
          }
          if (message.kind === "resync") {
            write(formatSseMessage("change", { e: [], all: true }));
            return;
          }
          const filtered = filterLiveChangesForViewer(message.payload, input.viewer);
          if (filtered) write(formatSseMessage("change", filtered));
        },
      });

      const unwatchSession = input.sessionWatch
        ? input.sessionWatch.watch.watch(input.sessionWatch.snapshot, (change) => {
            write(formatSseMessage("session", { [change]: true }));
            if (change === "revoked") stop();
          })
        : () => undefined;

      const heartbeat = setInterval(() => write(`: hb ${Date.now()}\n\n`), heartbeatMs);
      const maxAge = setTimeout(() => stop(), maxAgeMs);

      function stop() {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        clearTimeout(maxAge);
        unsubscribe();
        unwatchSession();
        input.signal.removeEventListener("abort", stop);
        totalStreams = Math.max(0, totalStreams - 1);
        const left = (openStreams.get(key) ?? 1) - 1;
        if (left > 0) openStreams.set(key, left);
        else openStreams.delete(key);
        try {
          controller.close();
        } catch {
          // already closed by the client
        }
      }
      cleanup = stop;

      input.signal.addEventListener("abort", stop);
      if (input.signal.aborted) {
        stop();
        return;
      }
      // Reconnect delay hint for EventSource, then the initial state.
      write(`retry: 5000\n\n`);
      // `v`: this server's build, so tabs left open across a deploy notice it on reconnect.
      write(formatSseMessage("ready", { listening: input.hub.isListening, v: APP_VERSION }));
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, { status: 200, headers: LIVE_STREAM_HEADERS });
}
