/**
 * Destino pós-login vindo da query (`?next=`). Só aceita caminho interno:
 * começa com "/" e não com "//" nem "/\" (o navegador trata ambos como host),
 * e sem "://". Qualquer outra coisa cai no fallback (open redirect).
 */
export function safeNextPath(
  raw: string | null | undefined,
  fallback = "/dashboard"
): string {
  if (!raw) return fallback;
  if (!raw.startsWith("/")) return fallback;
  if (raw.startsWith("//") || raw.startsWith("/\\")) return fallback;
  if (raw.includes("://")) return fallback;
  return raw;
}
