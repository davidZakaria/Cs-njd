import { Prisma } from "@prisma/client";

import { liveChangesForMutation, liveTopicForModel, LIVE_MUTATION_OPERATIONS } from "@/lib/live/live-events";
import type { LivePublisher } from "@/lib/live/live-publish";

/** True when Prisma tells us this query runs inside an interactive transaction. */
function inInteractiveTransaction(params: unknown): boolean {
  // Prisma passes its internal params alongside the documented ones; read defensively.
  const internal = (params as { __internalParams?: { transaction?: { kind?: string } } })
    ?.__internalParams;
  return internal?.transaction?.kind === "itx";
}

/**
 * Outermost Prisma layer: after a write to a watched model succeeds, record which area
 * changed so open screens can re-read (see lib/live/live-events.ts). It never changes the
 * query, its args or its result, and a failure to record is ignored.
 */
export function liveChangeExtension(publisher: LivePublisher) {
  return Prisma.defineExtension({
    name: "live-change",
    query: {
      $allModels: {
        async $allOperations(params) {
          const { model, operation, args, query } = params;
          if (!LIVE_MUTATION_OPERATIONS.has(operation) || !liveTopicForModel(model)) {
            return query(args);
          }
          const result = await query(args);
          try {
            publisher.record(liveChangesForMutation({ model, operation, args, result }), {
              untrackedTransaction: inInteractiveTransaction(params),
            });
          } catch {
            // Live updates are best-effort; the write already succeeded.
          }
          return result;
        },
      },
    },
  });
}

/**
 * Wrap a Prisma client so interactive and batch transactions publish their live changes
 * only after they commit. Every other property is passed through untouched.
 */
export function withLiveTransactions<T extends object>(client: T, publisher: LivePublisher): T {
  return new Proxy(client, {
    get(target, prop) {
      const value = Reflect.get(target, prop, target) as unknown;
      if (prop === "$transaction" && typeof value === "function") {
        const transaction = value as (...args: unknown[]) => Promise<unknown>;
        return (...args: unknown[]) =>
          publisher.runInTransaction(() => transaction.apply(target, args));
      }
      if (typeof value === "function") {
        return (value as (...args: unknown[]) => unknown).bind(target);
      }
      return value;
    },
  });
}
