"use client";

import type { InventoryTrialSource } from "@/lib/inventory-trial";
import { useInventoryLaunchPhase } from "./useInventoryLaunchPhase";

export function InventoryPhaseBadge({
  initialSource,
  className,
}: {
  initialSource: InventoryTrialSource;
  className?: string;
}) {
  const source = useInventoryLaunchPhase(initialSource);

  return (
    <span className={className} data-inventory-phase={source}>
      {source === "inventory_trial_waitlist"
        ? "Nueva aplicación web · Lanzamiento 1 de septiembre de 2026"
        : "Nueva aplicación web · Ya disponible"}
    </span>
  );
}
