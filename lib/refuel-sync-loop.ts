import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  listPending,
  markRejected,
  noteTransientFailure,
  removePending,
} from "@/lib/refuel-outbox";
import {
  buildInsertRow,
  classifyInsertResult,
  decideBeforeInsert,
  orderForSync,
  type PendingRefuel,
} from "@/lib/refuel-sync";

// Separado de refuel-sync-runner para ser testável em Node puro: refuel-outbox
// exporta um hook React e não carrega fora do navegador.

export type SyncResult = { synced: number; rejected: number; stoppedByNetwork: boolean };

export type OutboxOps = {
  listPending: typeof listPending;
  markRejected: typeof markRejected;
  removePending: typeof removePending;
  noteTransientFailure: typeof noteTransientFailure;
};

// Erro transitório do servidor (5xx, 429, sessão expirada) mantém o item
// pendente — mas um 5xx determinístico (bug de trigger, por exemplo) nunca passa.
// Depois deste número de respostas transitórias para o mesmo item ele vira
// "não enviado" (unknown), com "Tentar de novo", em vez de ficar aguardando
// para sempre sem o usuário saber. Queda de rede e timeout não contam.
export const MAX_TRANSIENT_ATTEMPTS = 5;

// Teto de cada consulta do sync. Com sinal fraco a requisição pode ficar
// pendurada sem nunca falhar; o abort chega como { status: 0 } (igual à queda de
// rede) e para a execução com o resto da fila pendente.
export const SYNC_QUERY_TIMEOUT_MS = 8000;

const timeout = () => AbortSignal.timeout(SYNC_QUERY_TIMEOUT_MS);

// Recebe as operações da fila por parâmetro.
// `stoppedByNetwork` vale para qualquer parada antecipada (rede, timeout, erro
// transitório do servidor ou erro numa consulta de que o km depende): o resto da
// fila segue pendente.
export async function runSync(
  supabase: SupabaseClient,
  userId: string,
  ops: OutboxOps
): Promise<SyncResult> {
  const result: SyncResult = { synced: 0, rejected: 0, stoppedByNetwork: false };
  const items = orderForSync(await ops.listPending(userId), userId);

  // Antes de qualquer rejeição: a linha pode já estar no servidor (um envio
  // anterior chegou mas a resposta se perdeu). Aí o reenvio cai no conflito de
  // hodômetro ou no limite — o trigger de limite é BEFORE INSERT e dispara antes
  // da chave primária —, mas o item está sincronizado.
  // "stop" quando nem isso dá para saber.
  async function existsOnServer(id: string): Promise<boolean | "stop"> {
    const existing = await supabase
      .from("refuels")
      .select("id")
      .eq("id", id)
      .limit(1)
      .abortSignal(timeout());
    if (existing.status === 0 || existing.error) return "stop";
    return Boolean(existing.data && existing.data.length > 0);
  }

  async function rejectUnlessOnServer(
    item: PendingRefuel,
    error: NonNullable<PendingRefuel["error"]>
  ): Promise<boolean> {
    const exists = await existsOnServer(item.id);
    if (exists === "stop") return false;
    if (exists) {
      await ops.removePending(item.id);
      result.synced++;
    } else {
      await ops.markRejected(item.id, error);
      result.rejected++;
    }
    return true;
  }

  for (const item of items) {
    const prevRes = await supabase
      .from("refuels")
      .select("odometer")
      .eq("vehicle_id", item.vehicle_id)
      .neq("id", item.id)
      .order("odometer", { ascending: false })
      .limit(1)
      .abortSignal(timeout());
    // Sem o anterior não dá para calcular o km, e pular este item quebraria a
    // cadeia do próximo: qualquer erro para tudo.
    if (prevRes.status === 0 || prevRes.error) {
      result.stoppedByNetwork = true;
      break;
    }
    const prevRaw = prevRes.data?.[0]?.odometer;
    const prev = prevRaw == null ? null : Number(prevRaw);

    if (decideBeforeInsert(item, prev) === "odometer_conflict") {
      // Pode ser um item já gravado que não saiu da fila, agora atrás de um
      // hodômetro maior: se a linha existe, está sincronizado.
      if (!(await rejectUnlessOnServer(item, "odometer_conflict"))) {
        result.stoppedByNetwork = true;
        break;
      }
      continue;
    }

    const outcome = classifyInsertResult(
      await supabase
        .from("refuels")
        .insert(buildInsertRow(item, prev))
        .abortSignal(timeout())
    );
    if (outcome === "network") {
      result.stoppedByNetwork = true;
      break;
    }
    if (outcome === "transient") {
      // O servidor respondeu, só que com erro: conta para o teto do item. No
      // teto ele é rejeitado (se a linha não estiver lá); a execução para de
      // qualquer jeito, porque o servidor não está aceitando gravações.
      const attempts = await ops.noteTransientFailure(item.id);
      if (attempts >= MAX_TRANSIENT_ATTEMPTS) {
        await rejectUnlessOnServer(item, "unknown");
      }
      result.stoppedByNetwork = true;
      break;
    }
    if (outcome === "ok" || outcome === "duplicate") {
      await ops.removePending(item.id);
      result.synced++;
      continue;
    }
    const error = outcome === "limit" ? "refuel_limit_reached" : "unknown";
    if (!(await rejectUnlessOnServer(item, error))) {
      result.stoppedByNetwork = true;
      break;
    }
  }
  return result;
}

type RunFn = (supabase: SupabaseClient, userId: string) => Promise<SyncResult>;

/**
 * Uma execução por vez. Quem chama durante uma execução não dispara outra em
 * paralelo (dois runs enviariam o mesmo item), mas agenda mais uma rodada logo
 * em seguida — a que está em andamento leu a fila antes do item novo existir —
 * e recebe a promise que só resolve depois dessa rodada extra. O resultado soma
 * as rodadas; `stoppedByNetwork` é o da última.
 */
export function createSingleFlight(run: RunFn) {
  let inFlight: Promise<SyncResult> | null = null;
  let again: { supabase: SupabaseClient; userId: string } | null = null;
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());

  async function loop(supabase: SupabaseClient, userId: string): Promise<SyncResult> {
    const total: SyncResult = { synced: 0, rejected: 0, stoppedByNetwork: false };
    let args = { supabase, userId };
    try {
      // Um tick antes de rodar: `inFlight` já está atribuído quando o finally
      // abaixo o limpa, mesmo que `run` lance de forma síncrona.
      await null;
      for (;;) {
        again = null;
        const r = await run(args.supabase, args.userId);
        total.synced += r.synced;
        total.rejected += r.rejected;
        total.stoppedByNetwork = r.stoppedByNetwork;
        if (!again) return total;
        args = again;
      }
    } finally {
      inFlight = null;
      again = null;
      notify();
    }
  }

  return {
    sync(supabase: SupabaseClient, userId: string): Promise<SyncResult> {
      if (inFlight) {
        again = { supabase, userId };
        return inFlight;
      }
      const p = loop(supabase, userId);
      inFlight = p;
      notify();
      return p;
    },
    isActive: (): boolean => inFlight !== null,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
