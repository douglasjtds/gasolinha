// Pede ao service worker (public/sw.js) para guardar as rotas que o app precisa
// para abrir a frio sem sinal, e para esquecê-las no logout. O SW valida a lista
// (mesma origem, allowlist) — aqui só se monta o pedido.
//
// Sem SW controlando a página (primeiro acesso, navegador sem suporte, SSR) não
// há a quem pedir: as funções não fazem nada.

/** true se a mensagem foi entregue a um SW que controla a página. */
function postToServiceWorker(message: unknown): boolean {
  if (typeof navigator === "undefined") return false;
  try {
    const controller = navigator.serviceWorker?.controller;
    if (!controller) return false;
    controller.postMessage(message);
    return true;
  } catch {
    // SW sendo trocado: o próximo carregamento online pede de novo
    return false;
  }
}

export function offlineRoutesFor(vehicleIds: string[]): string[] {
  const urls = ["/dashboard"];
  for (const id of vehicleIds) {
    const base = `/vehicles/${encodeURIComponent(id)}`;
    urls.push(base, `${base}/refuel/new`);
  }
  return urls;
}

// Aquecer custa 2N+1 páginas renderizadas no servidor. Uma vez por sessão do
// navegador para o mesmo conjunto de veículos basta: as visitas online seguintes
// já regravam cada página pelo network-first do SW.
const WARMED_KEY = "gasolinha:warmed-routes";

function readWarmed(): string | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage.getItem(WARMED_KEY);
  } catch {
    return null;
  }
}

function writeWarmed(value: string | null): void {
  try {
    if (typeof sessionStorage === "undefined") return;
    if (value === null) sessionStorage.removeItem(WARMED_KEY);
    else sessionStorage.setItem(WARMED_KEY, value);
  } catch {
    // sem storage: aquece de novo na próxima carga
  }
}

export function warmOfflineRoutes(vehicleIds: string[]): void {
  const key = JSON.stringify([...vehicleIds].sort());
  if (readWarmed() === key) return;
  // Só marca se havia um SW para receber; senão a próxima carga tenta de novo.
  if (postToServiceWorker({ type: "WARM_ROUTES", urls: offlineRoutesFor(vehicleIds) })) {
    writeWarmed(key);
  }
}

export function clearOfflinePages(): void {
  // O SW apaga as páginas: o próximo login na mesma aba precisa aquecer de novo.
  writeWarmed(null);
  postToServiceWorker({ type: "CLEAR_PAGES" });
}
