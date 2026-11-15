/**
 * Destino pós-login vindo da query (`?next=`). Só aceita caminho interno.
 * Rejeita controle (tab/CR/LF são removidos pelo navegador e transformariam
 * "/\t/evil.com" em "//evil.com") e barra invertida; exige "/" inicial sem
 * "//"; e confere por parse que a origem continua a interna.
 */
export function safeNextPath(
  raw: string | null | undefined,
  fallback = "/dashboard"
): string {
  if (!raw) return fallback;
  if (/[\u0000-\u001F\u007F\\]/.test(raw)) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//")) return fallback;
  try {
    const base = "http://internal.invalid";
    const url = new URL(raw, base);
    if (url.origin !== base) return fallback;
    const out = url.pathname + url.search + url.hash;
    // A normalização de "." e ".." pode produzir "//host": valida o resultado.
    if (!out.startsWith("/") || out.startsWith("//") || out.startsWith("/\\"))
      return fallback;
    return out;
  } catch {
    return fallback;
  }
}
