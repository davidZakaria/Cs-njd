"use client";

import { useEffect } from "react";

import { recordSpotlightRecentlyViewed } from "@/lib/spotlight/recently-viewed";

export function SpotlightRecentRecorder({
  unitId,
  unitCode,
  projectName,
}: {
  unitId: string;
  unitCode: string;
  projectName: string;
}) {
  useEffect(() => {
    recordSpotlightRecentlyViewed({ unitId, unitCode, projectName });
  }, [unitId, unitCode, projectName]);

  return null;
}