import { parseDecimal } from "@/lib/maintenance";

// Máscara "caixa eletrônico": a pessoa só digita dígitos e a vírgula entra
// sozinha (2, 5, 0, 0, 0 → 250,00). Sem separador de milhar de propósito: o
// valor continua sendo lido por parseDecimal/toNumber, que só trocam a vírgula.

export function maskDecimalInput(raw: string, decimals: number): string {
  const digits = raw.replace(/\D/g, "").replace(/^0+/, "");
  if (!digits) return "";
  if (decimals <= 0) return digits;
  const padded = digits.padStart(decimals + 1, "0");
  return `${padded.slice(0, -decimals)},${padded.slice(-decimals)}`;
}

// Normaliza o valor guardado no estado para exibição com a máscara — cobre o
// pré-preenchimento da edição ("40" → "40,000") e o ruído de float do delta do
// parcial. Idempotente sobre o que maskDecimalInput produz.
export function toMaskedDecimal(value: string, decimals: number): string {
  if (!value) return "";
  const n = parseDecimal(value);
  if (!Number.isFinite(n)) return "";
  return n.toFixed(decimals).replace(".", ",");
}
