import { describe, expect, it } from "vitest";

import {
  displayRoleMayAccessApi,
  canAccessTvPage,
  isTvStatsApiPath,
} from "@/lib/tv/tv-access";
import { canAccessRoute, getHomeRoute, isTvRoute } from "@/lib/rbac";
import { isPublicApiPath, roleMayAccessApi } from "@/lib/auth/api-access";

describe("TV access control", () => {
  it("routes DISPLAY users only to /tv", () => {
    expect(getHomeRoute("DISPLAY")).toBe("/tv");
    expect(canAccessRoute("DISPLAY", "/tv")).toBe(true);
    expect(canAccessRoute("DISPLAY", "/dashboard")).toBe(false);
    expect(canAccessRoute("DISPLAY", "/cases")).toBe(false);
    expect(canAccessRoute("DISPLAY", "/executive")).toBe(false);
  });

  it("allows executives and super admins on /tv", () => {
    expect(canAccessTvPage("MANAGEMENT")).toBe(true);
    expect(canAccessTvPage("SUPER_ADMIN")).toBe(true);
    expect(canAccessTvPage("CS_AGENT")).toBe(false);
    expect(canAccessRoute("MANAGEMENT", "/tv")).toBe(true);
    expect(canAccessRoute("SUPER_ADMIN", "/tv")).toBe(true);
  });

  it("blocks DISPLAY from non-TV API routes", () => {
    expect(isTvStatsApiPath("/api/tv/stats")).toBe(true);
    expect(isTvRoute("/tv")).toBe(true);
    expect(displayRoleMayAccessApi("/api/tv/stats")).toBe(true);
    expect(displayRoleMayAccessApi("/api/auth/session")).toBe(true);
    expect(displayRoleMayAccessApi("/api/units/unit-1/signed-protocol")).toBe(
      false
    );
    expect(roleMayAccessApi("DISPLAY", "/api/backups/abc")).toBe(false);
    expect(roleMayAccessApi("DISPLAY", "/api/tv/stats")).toBe(true);
    expect(roleMayAccessApi("MANAGEMENT", "/api/backups/abc")).toBe(true);
    expect(isPublicApiPath("/api/auth/session")).toBe(false);
    expect(isPublicApiPath("/api/system/maintenance")).toBe(true);
  });
});