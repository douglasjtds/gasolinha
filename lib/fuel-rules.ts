export const FUEL_DEFAULTS_BY_TYPE: Record<string, string[]> = {
  car: ["gasoline", "ethanol"],
  motorcycle: ["gasoline"],
  truck: ["diesel"],
};

const DISALLOWED_FUELS_BY_TYPE: Record<string, string[]> = {
  motorcycle: ["diesel"],
};

export function isFuelDisallowed(vehicleType: string, fuel: string): boolean {
  return (DISALLOWED_FUELS_BY_TYPE[vehicleType] ?? []).includes(fuel);
}
