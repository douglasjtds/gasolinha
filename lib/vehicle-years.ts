export const MIN_VEHICLE_YEAR = 1886;

export function buildYearOptions(now: Date = new Date()): number[] {
  const currentYear = now.getFullYear();
  return Array.from(
    { length: currentYear - MIN_VEHICLE_YEAR + 1 },
    (_, i) => currentYear - i,
  );
}
