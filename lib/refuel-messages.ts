// "1 abastecimento sincronizado" / "2 abastecimentos sincronizados".
export function refuelCount(
  n: number,
  singular: string,
  plural: string
): string {
  return `${n} ${n === 1 ? singular : plural}`;
}

export const syncedMessage = (n: number) =>
  refuelCount(n, "abastecimento sincronizado", "abastecimentos sincronizados");

export const rejectedMessage = (n: number) =>
  refuelCount(
    n,
    "abastecimento não pôde ser enviado",
    "abastecimentos não puderam ser enviados"
  );

export const waitingMessage = (n: number) =>
  `${refuelCount(n, "abastecimento aguardando", "abastecimentos aguardando")} envio`;

export const sendingMessage = (n: number) =>
  `Enviando ${refuelCount(n, "abastecimento", "abastecimentos")}…`;

// "1 abastecimento não enviado" / "2 abastecimentos não enviados" — o aviso
// permanente da barra para itens rejeitados.
export const notSentMessage = (n: number) =>
  refuelCount(n, "abastecimento não enviado", "abastecimentos não enviados");

// Confirmação ao sair da conta com itens ainda na fila (pendentes ou rejeitados).
export const logoutUnsentMessage = (n: number) =>
  n === 1
    ? "Você tem 1 abastecimento que ainda não foi enviado. Ele fica guardado neste aparelho e será enviado quando você entrar de novo nesta conta."
    : `Você tem ${n} abastecimentos que ainda não foram enviados. Eles ficam guardados neste aparelho e serão enviados quando você entrar de novo nesta conta.`;

export const OFFLINE_SAVED_MESSAGE =
  "Salvo offline — será enviado quando houver internet";

// Ids fixos dos toasts de resultado do sync: OutboxSync, "Tentar de novo" e o
// formulário podem anunciar a mesma execução; com o mesmo id um substitui o outro.
export const SYNC_OK_TOAST_ID = "refuel-sync-ok";
export const SYNC_REJECTED_TOAST_ID = "refuel-sync-rejected";

// O toast de "Salvo offline" é mostrado pela tela do veículo, não pelo
// formulário: sem rede a navegação vira recarga de documento e apagaria um
// toast disparado antes dela. A marca vai em sessionStorage com o id do veículo.
const OFFLINE_SAVED_KEY = "gasolinha:offline-saved-toast";

/** Marca o toast para a tela do veículo. false se não deu para marcar. */
export function markOfflineSavedToast(vehicleId: string): boolean {
  try {
    if (typeof sessionStorage === "undefined") return false;
    sessionStorage.setItem(OFFLINE_SAVED_KEY, vehicleId);
    return true;
  } catch {
    return false;
  }
}

/** true (e limpa a marca) se há um toast pendente para este veículo. */
export function consumeOfflineSavedToast(vehicleId: string): boolean {
  try {
    if (typeof sessionStorage === "undefined") return false;
    if (sessionStorage.getItem(OFFLINE_SAVED_KEY) !== vehicleId) return false;
    sessionStorage.removeItem(OFFLINE_SAVED_KEY);
    return true;
  } catch {
    return false;
  }
}
