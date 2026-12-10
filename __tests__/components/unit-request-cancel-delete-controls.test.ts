/**
 * @vitest-environment happy-dom
 */
import React from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => `requests.detail.${key}`,
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

const cancelUnitRequestAction = vi.fn();
const deleteUnitRequestAction = vi.fn();

vi.mock("@/lib/actions/unit-requests", () => ({
  cancelUnitRequestAction: (...args: unknown[]) => cancelUnitRequestAction(...args),
  deleteUnitRequestAction: (...args: unknown[]) => deleteUnitRequestAction(...args),
}));

describe("UnitRequestCancelDeleteControls", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    cancelUnitRequestAction.mockReset();
    deleteUnitRequestAction.mockReset();
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it("calls cancelUnitRequestAction when cancel is clicked", async () => {
    cancelUnitRequestAction.mockResolvedValue({ success: true });

    const { UnitRequestCancelDeleteControls } = await import(
      "@/components/requests/unit-request-cancel-delete-controls"
    );

    await act(async () => {
      root.render(
        React.createElement(UnitRequestCancelDeleteControls, {
          requestId: "req-cancel",
          canCancel: true,
          canDelete: false,
        })
      );
    });

    const cancelButton = container.querySelector("button");
    expect(cancelButton?.textContent).toContain("requests.detail.cancel");

    await act(async () => {
      cancelButton?.click();
    });

    await vi.waitFor(() => {
      expect(cancelUnitRequestAction).toHaveBeenCalledWith({
        requestId: "req-cancel",
      });
    });
  });

  it("calls deleteUnitRequestAction from the confirm dialog", async () => {
    deleteUnitRequestAction.mockResolvedValue({ success: true });

    const { UnitRequestCancelDeleteControls } = await import(
      "@/components/requests/unit-request-cancel-delete-controls"
    );

    await act(async () => {
      root.render(
        React.createElement(UnitRequestCancelDeleteControls, {
          requestId: "req-delete",
          canCancel: false,
          canDelete: true,
        })
      );
    });

    const deleteTrigger = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent?.includes("requests.detail.delete")
    );
    expect(deleteTrigger).toBeTruthy();

    await act(async () => {
      deleteTrigger?.click();
    });

    const confirmButton = Array.from(document.querySelectorAll("button")).find(
      (button) =>
        button.textContent?.includes("requests.detail.deleteConfirmButton")
    );
    expect(confirmButton).toBeTruthy();

    await act(async () => {
      confirmButton?.click();
    });

    await vi.waitFor(() => {
      expect(deleteUnitRequestAction).toHaveBeenCalledWith({
        requestId: "req-delete",
        reason: undefined,
      });
    });
  });
});