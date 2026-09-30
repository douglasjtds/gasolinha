/**
 * Detecta se a página está rodando como app instalado (standalone).
 *
 * O iOS não implementa `display-mode: standalone` no matchMedia em todas as
 * versões, por isso o fallback para o `navigator.standalone` proprietário do
 * Safari. Só pode ser chamada no browser.
 */
export function getIsStandalone(): boolean {
  if (window.matchMedia("(display-mode: standalone)").matches) return true;
  const nav = navigator as unknown as { standalone?: boolean };
  return nav.standalone === true;
}
