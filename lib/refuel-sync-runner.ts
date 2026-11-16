import type { SupabaseClient } from "@supabase/supabase-js";
import {
  listPending,
  markRejected,
  noteTransientFailure,
  removePending,
} from "@/lib/refuel-outbox";
import {
  createSingleFlight,
  runSync,
  type OutboxOps,
  type SyncResult,
} from "@/lib/refuel-sync-loop";

export type { SyncResult };

const realOps: OutboxOps = {
  listPending,
  markRejected,
  noteTransientFailure,
  removePending,
};

// Uma execução por vez, com rodada extra para quem chama no meio de uma — ver
// createSingleFlight em lib/refuel-sync-loop.ts.
const flight = createSingleFlight((supabase, userId) => runSync(supabase, userId, realOps));

export function syncOutbox(supabase: SupabaseClient, userId: string): Promise<SyncResult> {
  return flight.sync(supabase, userId);
}

/** Há uma execução do sync em andamento agora (para o "Enviando…" do indicador). */
export const isSyncActive = flight.isActive;

/** Assinatura para useSyncExternalStore: avisa quando uma execução começa ou termina. */
export const subscribeSyncActive = flight.subscribe;
