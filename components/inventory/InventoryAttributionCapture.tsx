"use client";

import { useEffect } from "react";
import { captureInventoryFirstTouch } from "@/lib/inventory-attribution";

export function InventoryAttributionCapture() {
  useEffect(() => {
    try {
      captureInventoryFirstTouch(window.location.href, window.localStorage);
    } catch {
      // Attribution must never make product content or forms unavailable.
    }
  }, []);

  return null;
}
