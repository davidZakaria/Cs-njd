import { describe, expect, it, vi } from "vitest";

import { useInboxLivePoll } from "@/hooks/use-inbox-live-poll";

const notifyInboxMarkRead = vi.fn();
const requestInboxLivePoll = vi.fn();

vi.mock("@/lib/notifications/inbox-live-coordinator", () => ({
  notifyInboxMarkRead: (...args: unknown[]) => notifyInboxMarkRead(...args),
  registerInboxLiveSubscriber: vi.fn(() => 1),
  unregisterInboxLiveSubscriber: vi.fn(),
  updateInboxLiveSubscriberMode: vi.fn(),
  requestInboxLivePoll: (...args: unknown[]) => requestInboxLivePoll(...args),
}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useEffect: (fn: () => void | (() => void)) => {
      const cleanup = fn();
      return cleanup;
    },
    useRef: <T,>(value: T) => ({ current: value }),
  };
});

describe("useInboxLivePoll mark-read helper", () => {
  it("afterInboxMarkRead delegates to the coordinator once without refresh", () => {
    notifyInboxMarkRead.mockClear();
    requestInboxLivePoll.mockClear();

    const { afterInboxMarkRead } = useInboxLivePoll("en", () => {});
    afterInboxMarkRead();

    expect(notifyInboxMarkRead).toHaveBeenCalledTimes(1);
    expect(requestInboxLivePoll).not.toHaveBeenCalled();
  });
});
