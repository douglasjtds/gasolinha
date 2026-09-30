import { isGasFuel } from "@/lib/fuel-rules";

type RefuelForCalc = {
  id: string;
  odometer: number;
  liters: number;
  total_cost: number;
};

type DerivedFields = {
  km_driven: number | null;
  km_per_liter: number | null;
  price_per_liter: number;
};

export function calculateDerivedFields(
  current: RefuelForCalc,
  previous: Pick<RefuelForCalc, "odometer"> | null
): DerivedFields {
  const pricePerLiter = current.total_cost / current.liters;

  if (!previous) {
    return { km_driven: null, km_per_liter: null, price_per_liter: pricePerLiter };
  }

  const kmDriven = current.odometer - previous.odometer;
  const kmPerLiter = kmDriven / current.liters;

  return {
    km_driven: kmDriven,
    km_per_liter: kmPerLiter,
    price_per_liter: pricePerLiter,
  };
}

/**
 * After deleting a refuel at `deletedIndex` from a date-descending array,
 * returns the update needed for the affected neighbor, or null.
 *
 * In the desc-sorted array:
 * - index 0 = most recent
 * - last index = oldest (baseline)
 *
 * The refuel at deletedIndex - 1 (chronologically next) needs recalculation
 * based on deletedIndex + 1 (chronologically previous to the deleted one).
 */
export function getRecalculationAfterDelete(
  refuelsSortedDesc: RefuelForCalc[],
  deletedIndex: number
): { refuelId: string; updates: { km_driven: number | null; km_per_liter: number | null } } | null {
  // Deleting the most recent refuel (index 0): no neighbor after it to recalculate
  if (deletedIndex === 0) return null;

  // The refuel chronologically after the deleted one
  const affected = refuelsSortedDesc[deletedIndex - 1];

  // The refuel chronologically before the deleted one (new predecessor of affected)
  const newPredecessor =
    deletedIndex + 1 < refuelsSortedDesc.length
      ? refuelsSortedDesc[deletedIndex + 1]
      : null;

  if (!newPredecessor) {
    // Deleted the oldest (baseline): affected becomes new baseline
    return {
      refuelId: affected.id,
      updates: { km_driven: null, km_per_liter: null },
    };
  }

  const kmDriven = affected.odometer - newPredecessor.odometer;
  const kmPerLiter = kmDriven / affected.liters;

  return {
    refuelId: affected.id,
    updates: { km_driven: kmDriven, km_per_liter: kmPerLiter },
  };
}

export function getAvgMonthlySpending(
  refuels: Array<{ date: string; total_cost: number | string }>
): { value: number; monthsCount: number } {
  if (refuels.length === 0) return { value: 0, monthsCount: 0 };
  const months = new Set(refuels.map((r) => r.date.slice(0, 7)));
  const total = refuels.reduce((sum, r) => sum + Number(r.total_cost), 0);
  return { value: total / months.size, monthsCount: months.size };
}

// km/L e km/m³ não podem ser somados na mesma média: GNV entra à parte.
export function getAvgConsumption(
  refuels: Array<{ fuel_type: string; km_per_liter: number | string | null }>
): { perLiter: number | null; perCubicMeter: number | null } {
  const avg = (values: number[]) =>
    values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : null;
  const liquid: number[] = [];
  const gas: number[] = [];
  for (const r of refuels) {
    if (r.km_per_liter === null) continue;
    (isGasFuel(r.fuel_type) ? gas : liquid).push(Number(r.km_per_liter));
  }
  return { perLiter: avg(liquid), perCubicMeter: avg(gas) };
}
