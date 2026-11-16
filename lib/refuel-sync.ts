import { calculateDerivedFields } from "@/lib/refuel-calculations";
import { getEffectivePlan, isUnlimited, PLANS } from "@/lib/plans";

export type PendingRefuel = {
  id: string;
  user_id: string;
  vehicle_id: string;
  odometer: number;
  liters: number;
  total_cost: number;
  fuel_type: string;
  notes: string | null;
  date: string; // YYYY-MM-DD
  created_at: string; // ISO
  status: "pending" | "rejected";
  error: "refuel_limit_reached" | "odometer_conflict" | "unknown" | null;
  // Respostas transitórias do servidor (5xx, 429, 401) já recebidas no envio
  // deste item — ver MAX_TRANSIENT_ATTEMPTS em lib/refuel-sync-loop.ts.
  attempts?: number;
};

export type CachedPlan = { plan: string | null; plan_expires_at: string | null };

// Itens a enviar, do mesmo usuário, em ordem crescente de hodômetro por veículo:
// o km de cada um depende do anterior já estar no servidor.
export function orderForSync(items: PendingRefuel[], userId: string): PendingRefuel[] {
  return items
    .filter((i) => i.user_id === userId && i.status === "pending")
    .sort((a, b) =>
      a.vehicle_id === b.vehicle_id
        ? a.odometer - b.odometer
        : a.vehicle_id < b.vehicle_id
          ? -1
          : 1
    );
}

export function latestKnownOdometer(
  serverOdometers: number[],
  pending: PendingRefuel[],
  vehicleId: string
): number | null {
  const all = [
    ...serverOdometers,
    ...pending
      .filter((p) => p.vehicle_id === vehicleId && p.status === "pending")
      .map((p) => p.odometer),
  ];
  return all.length > 0 ? Math.max(...all) : null;
}

export function offlineLimitReached(
  cached: CachedPlan,
  serverCount: number,
  pendingCount: number
): boolean {
  const limit = PLANS[getEffectivePlan(cached.plan, cached.plan_expires_at)]
    .refuelLimitPerVehicle;
  return !isUnlimited(limit) && serverCount + pendingCount >= limit;
}

export function decideBeforeInsert(
  item: PendingRefuel,
  prevOdometerExcludingSelf: number | null
): "insert" | "odometer_conflict" {
  return prevOdometerExcludingSelf !== null && item.odometer <= prevOdometerExcludingSelf
    ? "odometer_conflict"
    : "insert";
}

export function buildInsertRow(
  item: PendingRefuel,
  prevOdometer: number | null
): Record<string, unknown> {
  const derived = calculateDerivedFields(
    item,
    prevOdometer === null ? null : { odometer: prevOdometer }
  );
  return {
    id: item.id,
    user_id: item.user_id,
    vehicle_id: item.vehicle_id,
    odometer: item.odometer,
    liters: item.liters,
    total_cost: item.total_cost,
    fuel_type: item.fuel_type,
    notes: item.notes,
    date: item.date,
    ...derived,
  };
}

// "transient": o servidor respondeu, mas com algo que passa sozinho (5xx, 429,
// sessão vencida) — o item segue pendente, como na queda de rede. Só "limit" e
// "other" (4xx de verdade: constraint, RLS) viram rejeição.
export type SyncOutcome = "ok" | "duplicate" | "limit" | "network" | "transient" | "other";

// 403 de sessão vencida, e não de RLS: os erros de JWT do PostgREST (PGRST30x)
// ou a mensagem do JWT. RLS (42501) é rejeição permanente.
function isAuthExpiry(error: { code?: string; message?: string }): boolean {
  return Boolean(error.code?.startsWith("PGRST30") || /jwt/i.test(error.message ?? ""));
}

export function classifyInsertResult(res: {
  status: number;
  error: { code?: string; message?: string } | null;
}): SyncOutcome {
  // Status 0 também é o abort do AbortSignal.timeout: o supabase-js resolve
  // com { status: 0, error: { message: "TimeoutError: ..." } }.
  if (res.status === 0) return "network";
  if (!res.error) return "ok";
  if (res.error.code === "23505") return "duplicate";
  if (res.error.message?.includes("refuel_limit_reached")) return "limit";
  if (
    res.status >= 500 ||
    res.status === 429 ||
    res.status === 401 ||
    (res.status === 403 && isAuthExpiry(res.error))
  ) {
    return "transient";
  }
  return "other";
}

export type DisplayRefuel<R> = (
  | R
  | (PendingRefuel & {
      km_driven: number | null;
      km_per_liter: number | null;
      price_per_liter: number;
    })
) & { pendingStatus?: "pending" | "rejected" };

export function mergeForDisplay<
  R extends { odometer: number | string; date: string; created_at: string },
>(server: R[], pending: PendingRefuel[], vehicleId: string): DisplayRefuel<R>[] {
  // Entre o insert no servidor e a saída da fila o item existe nos dois lugares.
  const serverIds = new Set(server.map((s) => (s as { id?: string }).id));
  const mine = pending
    .filter((p) => p.vehicle_id === vehicleId && !serverIds.has(p.id))
    .sort((a, b) => a.odometer - b.odometer);

  // Maior hodômetro já visto (servidor ou pendente anterior) é a base do km.
  let base: number | null =
    server.length > 0 ? Math.max(...server.map((s) => Number(s.odometer))) : null;

  const merged: DisplayRefuel<R>[] = [...server];
  for (const p of mine) {
    if (p.status === "rejected") {
      // Rejeitado não será gravado: não entra na cadeia nem ganha km.
      const { price_per_liter } = calculateDerivedFields(p, null);
      merged.push({
        ...p,
        km_driven: null,
        km_per_liter: null,
        price_per_liter,
        pendingStatus: "rejected",
      });
      continue;
    }
    if (base !== null && p.odometer <= base) {
      // Abaixo (ou igual) do maior já visto: o km sairia negativo e entraria
      // nas médias. Fica sem km e não muda a base; o sync decide o destino dele.
      const { price_per_liter } = calculateDerivedFields(p, null);
      merged.push({
        ...p,
        km_driven: null,
        km_per_liter: null,
        price_per_liter,
        pendingStatus: "pending",
      });
      continue;
    }
    const derived = calculateDerivedFields(p, base === null ? null : { odometer: base });
    merged.push({ ...p, ...derived, pendingStatus: "pending" });
    base = p.odometer;
  }

  return merged.sort((a, b) =>
    a.date !== b.date
      ? a.date < b.date ? 1 : -1
      : a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0
  );
}
