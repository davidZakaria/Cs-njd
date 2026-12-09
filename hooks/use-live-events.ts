"use client";

import { useEffect, useRef, useState } from "react";

import type { LiveClientMessage } from "@/lib/live/live-events";
import { subscribeLive } from "@/lib/live/live-connection";

/**
 * Listen to a live stream (shared per tab) while `url` is set. Returns whether the stream
 * is healthy, i.e. the server confirmed it is listening for changes; callers use that to
 * slow their timed polling down to a safety net.
 */
export function useLiveEvents(
  url: string | null,
  onMessage: (message: LiveClientMessage) => void
): boolean {
  const onMessageRef = useRef(onMessage);
  useEffect(() => {
    onMessageRef.current = onMessage;
  }, [onMessage]);
  const [healthy, setHealthy] = useState(false);

  useEffect(() => {
    if (!url) return;
    const unsubscribe = subscribeLive(url, {
      onMessage: (message) => onMessageRef.current(message),
      onHealthChange: setHealthy,
    });
    return () => {
      unsubscribe();
      setHealthy(false);
    };
  }, [url]);

  return url ? healthy : false;
}
