"use client";

import { WifiOff } from "lucide-react";
import { useOfflineStatus } from "@/lib/use-offline-status";

export function OfflineIndicator() {
  const isOffline = useOfflineStatus();
  if (!isOffline) return null;

  return (
    <div className="bg-muted text-muted-foreground border-b border-border text-xs py-1.5 px-4 flex items-center justify-center gap-2">
      <WifiOff className="size-3" />
      Você está offline. Algumas informações podem não carregar.
    </div>
  );
}
