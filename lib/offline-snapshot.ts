import { readCache } from "@/lib/offline-cache";
import type { CachedPlan } from "@/lib/refuel-sync";

export const planCacheKey = (userId: string) => `gasolinha:cache:plan:${userId}`;

export type VehicleSnapshot = {
  vehicle: {
    id: string;
    model: string;
    nickname: string | null;
    type: string;
    fuel_types: string[];
  };
  serverOdometers: number[];
  serverCount: number;
};

type Rec = Record<string, unknown>;

const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null;

/** `data` de uma entrada de cache (`{ data, cachedAt }`), ou undefined. */
const dataOf = (entry: unknown): unknown => (isRec(entry) ? entry.data : undefined);

function build(vehicle: unknown, refuels: unknown): VehicleSnapshot | null {
  if (!isRec(vehicle) || typeof vehicle.id !== "string") return null;
  const list = Array.isArray(refuels) ? refuels : [];
  return {
    vehicle: {
      id: vehicle.id,
      model: String(vehicle.model ?? ""),
      nickname: typeof vehicle.nickname === "string" ? vehicle.nickname : null,
      type: String(vehicle.type ?? ""),
      fuel_types: Array.isArray(vehicle.fuel_types)
        ? (vehicle.fuel_types as string[])
        : [],
    },
    serverOdometers: list
      .map((r) => (isRec(r) ? Number(r.odometer) : NaN))
      .filter((n) => Number.isFinite(n)),
    serverCount: list.length,
  };
}

/**
 * Monta o que o formulário offline precisa a partir dos caches de tela. As
 * entradas chegam como `readCache` as devolve (`{ data, cachedAt }`). O cache
 * da tela do veículo é o mais fresco; o do dashboard é o plano B.
 */
export function snapshotFromCaches(
  vehicleCache: unknown,
  dashboardCache: unknown,
  vehicleId: string
): VehicleSnapshot | null {
  const fromVehicle = dataOf(vehicleCache);
  if (isRec(fromVehicle) && isRec(fromVehicle.vehicle) && fromVehicle.vehicle.id === vehicleId) {
    return build(fromVehicle.vehicle, fromVehicle.refuels);
  }

  const fromDashboard = dataOf(dashboardCache);
  if (Array.isArray(fromDashboard)) {
    const found = fromDashboard.find((v) => isRec(v) && v.id === vehicleId);
    if (found) return build(found, (found as Rec).refuels);
  }
  return null;
}

/**
 * Plano B da tela do veículo offline, quando ela nunca foi aberta online (só
 * aquecida pelo service worker): o veículo e seus abastecimentos vêm do cache
 * do dashboard (`select("*, refuels(*)")`). Os abastecimentos saem na ordem da
 * consulta da tela (data e criação, mais recentes primeiro). Manutenções não
 * estão nesse cache. Veículo ausente devolve null.
 */
export function vehicleFromDashboardCache(
  dashboardCache: unknown,
  vehicleId: string
): { vehicle: Rec; refuels: Rec[] } | null {
  const list = dataOf(dashboardCache);
  if (!Array.isArray(list)) return null;
  const found = list.find((v): v is Rec => isRec(v) && v.id === vehicleId);
  if (!found) return null;
  const { refuels, ...vehicle } = found;
  const rows = (Array.isArray(refuels) ? refuels : []).filter(isRec);
  rows.sort(
    (a, b) =>
      String(b.date ?? "").localeCompare(String(a.date ?? "")) ||
      String(b.created_at ?? "").localeCompare(String(a.created_at ?? ""))
  );
  return { vehicle, refuels: rows };
}

export function readVehicleSnapshot(
  userId: string,
  vehicleId: string
): VehicleSnapshot | null {
  return snapshotFromCaches(
    readCache(`gasolinha:cache:vehicle:${vehicleId}`),
    readCache(`gasolinha:cache:dashboard:${userId}`),
    vehicleId
  );
}

export function readCachedPlan(userId: string): CachedPlan | null {
  return readCache<CachedPlan>(planCacheKey(userId))?.data ?? null;
}
