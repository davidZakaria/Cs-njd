import { describe, expect, it, vi } from "vitest";

import { afterInboxMarkRead } from "@/hooks/use-inbox-live-poll";

const notifyInboxMarkRead = vi.fn();
const requestInboxLivePoll = vi.fn();

vi.mock("@/lib/notifications/inbox-live-coordinator", () => ({
  notifyInboxMarkRead: (...args: unknown[]) => notifyInboxMarkRead(...args),
  registerInboxLiveSubscriber: vi.fn(() => 1),
  unregisterInboxLiveSubscriber: vi.fn(),
  updateInboxLiveSubscriberMode: vi.fn(),
  requestInboxLivePoll: (...args: unknown[]) => requestInboxLivePoll(...args),
}));

describe("afterInboxMarkRead", () => {
  it("delegates to the coordinator once without an extra manual refresh", () => {
    notifyInboxMarkRead.mockClear();
    requestInboxLivePoll.mockClear();

    afterInboxMarkRead();

    expect(notifyInboxMarkRead).toHaveBeenCalledTimes(1);
    expect(requestInboxLivePoll).not.toHaveBeenCalled();
  });
});
