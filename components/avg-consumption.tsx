function format(value: number): string {
  return value.toFixed(1);
}

/**
 * Valor + legenda do tile de consumo médio. km/L e km/m³ (GNV) não se somam:
 * com os dois tipos no histórico, o tile mostra uma linha para cada.
 */
export function AvgConsumption({
  perLiter,
  perCubicMeter,
  valueClassName,
  labelClassName,
}: {
  perLiter: number | null;
  perCubicMeter: number | null;
  valueClassName: string;
  labelClassName: string;
}) {
  if (perLiter !== null && perCubicMeter !== null) {
    return (
      <>
        <p className={valueClassName}>
          {format(perLiter)} <span className="text-[10px] font-normal">km/L</span>
        </p>
        <p className={valueClassName}>
          {format(perCubicMeter)}{" "}
          <span className="text-[10px] font-normal">km/m³</span>
        </p>
        <p className={labelClassName}>consumo médio</p>
      </>
    );
  }

  const isGasOnly = perLiter === null && perCubicMeter !== null;
  const value = isGasOnly ? perCubicMeter : perLiter;
  return (
    <>
      <p className={valueClassName}>{value !== null ? format(value) : "—"}</p>
      <p className={labelClassName}>{isGasOnly ? "km/m³ médio" : "km/L médio"}</p>
    </>
  );
}
