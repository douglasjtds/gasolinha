/**
 * Funções puras da transferência de propriedade de veículo.
 *
 * Sem `server-only`: usado no cliente (diálogo do vendedor, tela do comprador)
 * e no servidor (rotas). Não toca em banco nem em rede.
 */

export type TransferOptions = {
  includeRefuels: boolean;
  includeMaintenances: boolean;
  includeCosts: boolean;
  includeNotes: boolean;
  includeAttachments: boolean;
};

export const DEFAULT_TRANSFER_OPTIONS: TransferOptions = {
  includeRefuels: true,
  includeMaintenances: true,
  includeCosts: false,
  includeNotes: false,
  includeAttachments: false,
};

export const TRANSFER_TTL_DAYS = 7;

// Sem 0/O/1/I para o código não ser lido errado em voz alta ou à mão.
export const TRANSFER_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const TRANSFER_CODE_LENGTH = 8;

export function generateTransferCode(): string {
  const bytes = new Uint32Array(TRANSFER_CODE_LENGTH);
  crypto.getRandomValues(bytes);
  let code = "";
  for (const n of bytes) {
    code += TRANSFER_CODE_ALPHABET[n % TRANSFER_CODE_ALPHABET.length];
  }
  return code;
}

export function normalizeTransferCode(raw: string): string | null {
  const code = raw.trim().toUpperCase().replace(/[\s-]/g, "");
  if (code.length !== TRANSFER_CODE_LENGTH) return null;
  for (const ch of code) {
    if (!TRANSFER_CODE_ALPHABET.includes(ch)) return null;
  }
  return code;
}

const OPTION_KEYS = Object.keys(DEFAULT_TRANSFER_OPTIONS) as (keyof TransferOptions)[];

export function parseTransferOptions(body: unknown): TransferOptions | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const input = body as Record<string, unknown>;

  const options: TransferOptions = { ...DEFAULT_TRANSFER_OPTIONS };
  for (const key of OPTION_KEYS) {
    if (!(key in input) || input[key] === undefined) continue;
    const value = input[key];
    if (typeof value !== "boolean") return null;
    options[key] = value;
  }

  if (!options.includeRefuels && !options.includeMaintenances) return null;
  if (!options.includeMaintenances) options.includeAttachments = false;

  return options;
}

export type TransferStatus = "pending" | "accepted" | "cancelled" | "expired";

export function effectiveTransferStatus(
  t: { status: TransferStatus; expires_at: string },
  now: Date = new Date(),
): TransferStatus {
  if (t.status === "pending" && new Date(t.expires_at).getTime() <= now.getTime()) {
    return "expired";
  }
  return t.status;
}

// Aceita qualquer linha: abastecimento pendente da fila offline não tem a
// coluna e nunca é herdado.
export function isInherited(row: object): boolean {
  return (
    "inherited_from_transfer_id" in row && row.inherited_from_transfer_id != null
  );
}

export function ownRecords<T extends object>(rows: T[]): T[] {
  return rows.filter((row) => !isInherited(row));
}

export function formatTransferCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}
