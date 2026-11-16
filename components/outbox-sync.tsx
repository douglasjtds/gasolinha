"use client";

import { useEffect, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { readCache } from "@/lib/offline-cache";
import { LAST_USER_KEY, getCurrentUserOrOffline } from "@/lib/supabase-result";
import { usePendingRefuels } from "@/lib/refuel-outbox";
import { syncOutbox } from "@/lib/refuel-sync-runner";
import {
  SYNC_OK_TOAST_ID,
  SYNC_REJECTED_TOAST_ID,
  rejectedMessage,
  syncedMessage,
} from "@/lib/refuel-messages";

// Com itens pendentes, tenta de novo neste intervalo: sinal fraco não dispara
// "online" nem "offline", e uma execução que parou por rede não volta sozinha.
const RETRY_INTERVAL_MS = 45_000;

async function runSync() {
  try {
    const supabase = createClient();
    const user = await getCurrentUserOrOffline(supabase);
    // Só com usuário confirmado online: a identidade offline é a do cache, e
    // enviar com ela sem sessão válida só falharia (ou pior, seria de outra conta).
    if (!user || user.offline) return;
    const { synced, rejected } = await syncOutbox(supabase, user.id);
    if (synced > 0) toast.success(syncedMessage(synced), { id: SYNC_OK_TOAST_ID });
    if (rejected > 0) toast.error(rejectedMessage(rejected), { id: SYNC_REJECTED_TOAST_ID });
  } catch {
    // Falha de rede/IndexedDB: os itens continuam na fila para o próximo gatilho.
  }
}

const subscribeNever = () => () => {};

function readLastUser(): string | null {
  const id = readCache<string>(LAST_USER_KEY)?.data;
  return typeof id === "string" && id ? id : null;
}

// Dispara o envio da fila de abastecimentos. Não renderiza nada.
export function OutboxSync() {
  useEffect(() => {
    runSync();
    navigator.storage?.persist?.().catch(() => {});

    const onVisible = () => {
      if (document.visibilityState === "visible") runSync();
    };
    window.addEventListener("online", runSync);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("online", runSync);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  // Timer só enquanto este usuário tem itens pendentes; sem fila, nenhum request.
  const userId = useSyncExternalStore(subscribeNever, readLastUser, () => null);
  const hasPending = usePendingRefuels(userId).some((p) => p.status === "pending");
  useEffect(() => {
    if (!hasPending) return;
    const timer = window.setInterval(runSync, RETRY_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [hasPending]);

  return null;
}
