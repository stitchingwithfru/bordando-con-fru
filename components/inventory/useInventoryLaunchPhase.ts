"use client";

import { useEffect, useState } from "react";
import {
  getInventoryTrialSource,
  INVENTORY_TRIAL_CUTOFF_MS,
  type InventoryTrialSource,
} from "@/lib/inventory-trial";

const MAX_TIMER_DELAY = 2_147_000_000;

export function useInventoryLaunchPhase(initialSource: InventoryTrialSource) {
  const [source, setSource] = useState(initialSource);

  useEffect(() => {
    let timer: number | undefined;

    const refresh = () => {
      if (timer !== undefined) window.clearTimeout(timer);
      const nextSource = getInventoryTrialSource();
      setSource(nextSource);

      if (nextSource === "inventory_trial_waitlist") {
        const delay = Math.max(
          0,
          Math.min(INVENTORY_TRIAL_CUTOFF_MS - Date.now() + 25, MAX_TIMER_DELAY),
        );
        timer = window.setTimeout(refresh, delay);
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") refresh();
    };

    refresh();
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  return source;
}
