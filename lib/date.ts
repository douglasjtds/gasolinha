const BRASILIA_TZ = "America/Sao_Paulo";

export function getBrasiliaToday(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: BRASILIA_TZ });
}

export function formatDateBR(dateStr: string): string {
  const [y, m, d] = dateStr.split("-");
  return `${d}/${m}/${y}`;
}
