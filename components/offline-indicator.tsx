"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { AlertTriangle, Clock, RefreshCw, WifiOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { useOfflineStatus } from "@/lib/use-offline-status";
import { readCache } from "@/lib/offline-cache";
import { LAST_USER_KEY } from "@/lib/supabase-result";
import { usePendingRefuels } from "@/lib/refuel-outbox";
import { isSyncActive, subscribeSyncActive } from "@/lib/refuel-sync-runner";
import { notSentMessage, sendingMessage, waitingMessage } from "@/lib/refuel-messages";

const BAR =
  "bg-muted text-muted-foreground border-b border-border text-xs py-1.5 px-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center";

const subscribeNever = () => () => {};

function readLastUser(): string | null {
  const id = readCache<string>(LAST_USER_KEY)?.data;
  return typeof id === "string" && id ? id : null;
}

export function OfflineIndicator() {
  const isOffline = useOfflineStatus();
  // localStorage só existe no cliente: o snapshot do servidor é null.
  const userId = useSyncExternalStore(subscribeNever, readLastUser, () => null);
  // "Enviando…" só enquanto uma execução do sync existe de fato.
  const syncing = useSyncExternalStore(subscribeSyncActive, isSyncActive, () => false);

  const items = usePendingRefuels(userId);
  const pendingCount = items.filter((p) => p.status === "pending").length;
  // Rejeitados não são reenviados sozinhos, mas o aviso fica até o usuário
  // resolver — a barra sumir leria como "enviado".
  const rejected = items.filter((p) => p.status === "rejected");

  if (!isOffline && pendingCount === 0 && rejected.length === 0) return null;

  const sending = syncing && pendingCount > 0;
  const pendingText =
    pendingCount > 0
      ? sending
        ? sendingMessage(pendingCount)
        : `${waitingMessage(pendingCount)}.`
      : null;

  let text: string | null;
  if (isOffline) {
    text = pendingText
      ? `Você está offline. ${pendingText}`
      : rejected.length > 0
        ? "Você está offline."
        : "Você está offline. Algumas informações podem não carregar.";
  } else {
    text = pendingText;
  }

  const Icon = isOffline ? WifiOff : sending ? RefreshCw : Clock;

  return (
    <div className={BAR} role="status">
      {text && (
        <span className="inline-flex items-center gap-2">
          <Icon className={cn("size-3 shrink-0", sending && "animate-spin")} />
          <span className="tabular-nums">{text}</span>
        </span>
      )}
      {rejected.length > 0 && (
        <Link
          href={`/vehicles/${rejected[0].vehicle_id}`}
          className="inline-flex items-center gap-1 font-medium text-destructive underline-offset-2 hover:underline"
        >
          <AlertTriangle className="size-3 shrink-0" />
          <span className="tabular-nums">{notSentMessage(rejected.length)}</span>
        </Link>
      )}
    </div>
  );
}
