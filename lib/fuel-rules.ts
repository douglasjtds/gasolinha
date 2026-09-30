// "cng" = GNV. O valor fica em inglês como o resto do banco; a UI mostra "GNV".
// GNV é vendido em m³: a quantidade vai na coluna `liters` e km_per_liter /
// price_per_liter guardam km/m³ e R$/m³ nesses abastecimentos.
export const FUEL_OPTIONS = [
  { value: "gasoline", label: "Gasolina" },
  { value: "ethanol", label: "Etanol" },
  { value: "diesel", label: "Diesel" },
  { value: "cng", label: "GNV" },
] as const;

const FUEL_LABELS: Record<string, string> = Object.fromEntries(
  FUEL_OPTIONS.map((o) => [o.value, o.label])
);

export function fuelLabel(fuel: string): string {
  return FUEL_LABELS[fuel] ?? fuel;
}

export function isGasFuel(fuel: string): boolean {
  return fuel === "cng";
}

export function fuelUnit(fuel: string): "L" | "m³" {
  return isGasFuel(fuel) ? "m³" : "L";
}

export const FUEL_DEFAULTS_BY_TYPE: Record<string, string[]> = {
  car: ["gasoline", "ethanol"],
  motorcycle: ["gasoline"],
  truck: ["diesel"],
};

const DISALLOWED_FUELS_BY_TYPE: Record<string, string[]> = {
  motorcycle: ["diesel", "cng"],
};

export function isFuelDisallowed(vehicleType: string, fuel: string): boolean {
  return (DISALLOWED_FUELS_BY_TYPE[vehicleType] ?? []).includes(fuel);
}
