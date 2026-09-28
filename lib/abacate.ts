import "server-only";
import crypto from "node:crypto";

/**
 * Wrapper da API do AbacatePay (https://docs.abacatepay.com).
 *
 * Usamos o Checkout Transparente (/transparents) em vez de checkout hospedado:
 * ele devolve o código copia-e-cola e o QR em base64 para renderizar dentro do
 * PWA, sem redirect para fora — e tem simulate-payment, que deixa o fluxo
 * inteiro testável em dev mode.
 *
 * Convenções da API: valores sempre em centavos, moeda sempre BRL, e todas as
 * respostas vêm no envelope { data, success, error }.
 */

const API_BASE = "https://api.abacatepay.com/v2";

// QR expira em 30 min por padrão. Geramos o código quando o usuário clica em
// pagar, nunca com antecedência — por isso a janela curta não incomoda.
const DEFAULT_EXPIRES_IN_SECONDS = 30 * 60;

export type AbacatePixCharge = {
  id: string;
  brCode: string;
  brCodeBase64: string;
  amount: number;
  status: string;
  expiresAt: string | null;
};

export function isAbacateConfigured(): boolean {
  return Boolean(process.env.ABACATEPAY_API_KEY);
}

function apiKey(): string {
  const key = process.env.ABACATEPAY_API_KEY;
  if (!key) {
    throw new Error("ABACATEPAY_API_KEY não configurada.");
  }
  return key;
}

type Envelope<T> = { data: T | null; success?: boolean; error: string | null };

async function request<T>(
  path: string,
  init: { method: "GET" | "POST"; body?: unknown }
): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    method: init.method,
    headers: {
      Authorization: `Bearer ${apiKey()}`,
      "Content-Type": "application/json",
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });

  const text = await response.text();
  let payload: Envelope<T> | null = null;
  try {
    payload = text ? (JSON.parse(text) as Envelope<T>) : null;
  } catch {
    // Resposta não-JSON (gateway, HTML de erro). Cai no throw abaixo.
  }

  if (!response.ok || !payload || payload.error || payload.data === null) {
    const detail = payload?.error ?? text.slice(0, 200) ?? "sem corpo";
    throw new Error(`AbacatePay ${init.method} ${path} falhou (${response.status}): ${detail}`);
  }

  return payload.data;
}

type CreatePixChargeInput = {
  amountCents: number;
  description: string;
  customer?: { name?: string; email?: string; taxId?: string; cellphone?: string };
  expiresInSeconds?: number;
  metadata?: Record<string, unknown>;
};

export async function createPixCharge(
  input: CreatePixChargeInput
): Promise<AbacatePixCharge> {
  const data = await request<{
    id: string;
    brCode: string;
    brCodeBase64: string;
    amount: number;
    status: string;
    expiresAt?: string | null;
  }>("/transparents/create", {
    method: "POST",
    body: {
      data: {
        amount: input.amountCents,
        description: input.description,
        expiresIn: input.expiresInSeconds ?? DEFAULT_EXPIRES_IN_SECONDS,
        ...(input.customer ? { customer: input.customer } : {}),
        ...(input.metadata ? { metadata: input.metadata } : {}),
      },
    },
  });

  return {
    id: data.id,
    brCode: data.brCode,
    brCodeBase64: data.brCodeBase64,
    amount: data.amount,
    status: data.status,
    expiresAt: data.expiresAt ?? null,
  };
}

export async function checkPixCharge(
  id: string
): Promise<{ id: string; status: string }> {
  return request<{ id: string; status: string }>(
    `/transparents/check?id=${encodeURIComponent(id)}`,
    { method: "GET" }
  );
}

/**
 * Chave pública fixa do AbacatePay, usada como chave do HMAC dos webhooks.
 *
 * Isto é contraintuitivo e a documentação se contradiz: a prosa diz que os
 * payloads são assinados com o SEU secret, mas os exemplos oficiais em Node,
 * Python e Go usam esta constante — idêntica byte a byte nas três, então não é
 * typo. Valor conferido em duas leituras independentes de
 * https://docs.abacatepay.com/pages/webhooks/security (256 caracteres).
 *
 * Consequência prática, e o motivo de nunca remover a checagem do secret em
 * verifyWebhookSecret: como esta chave é pública, qualquer um que leia a
 * documentação consegue forjar um HMAC válido. O HMAC aqui é checagem de
 * integridade, não de autenticidade. O secret na query string é o único fator
 * que prova que a requisição é da nossa conta.
 */
const ABACATEPAY_PUBLIC_KEY =
  "t9dXRhHHo3yDEj5pVDYz0frf7q6bMKyMRmxxCPIPp3RCplBfXRxqlC6ZpiWmOqj4L63qEaeUOtrCI8P0VMUgo6iIga2ri9ogaHFs0WIIywSMg0q7RmBfybe1E5XJcfC4IW3alNqym0tXoAKkzvfEjZxV6bE0oG2zJrNNYmUCKZyV0KZ3JS8Votf9EAWWYdiDkMkpbMdPggfh1EqHlVkMiTady6jOR3hyzGEHrIz2Ret0xHKMbiqkr9HS1JhNHDX9";

/**
 * Fator de autenticação de verdade: o secret que cadastramos ao criar o webhook
 * e que o AbacatePay devolve na query string de cada entrega.
 */
export function verifyWebhookSecret(url: string): boolean {
  const expected = process.env.ABACATEPAY_WEBHOOK_SECRET;
  if (!expected) return false;

  const received = new URL(url).searchParams.get("webhookSecret");
  if (!received) return false;

  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * HMAC-SHA256 do corpo CRU, em base64, comparado em tempo constante.
 *
 * O corpo precisa ser o texto exato recebido: se for re-serializado com
 * JSON.stringify antes do hash, a assinatura não bate.
 */
export function verifyWebhookSignature(
  rawBody: string,
  signatureFromHeader: string | null
): boolean {
  if (!signatureFromHeader) return false;

  const expected = crypto
    .createHmac("sha256", ABACATEPAY_PUBLIC_KEY)
    .update(Buffer.from(rawBody, "utf8"))
    .digest("base64");

  const a = Buffer.from(expected);
  const b = Buffer.from(signatureFromHeader);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
