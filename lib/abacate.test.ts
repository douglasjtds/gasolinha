import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { verifyWebhookSecret, verifyWebhookSignature } from "@/lib/abacate";

/**
 * Cópia deliberada da chave pública do AbacatePay que está em lib/abacate.ts.
 * Sem ela não dá para forjar uma assinatura válida e provar o caminho feliz.
 *
 * Se este teste falhar logo depois de uma troca de chave, é a cópia aqui que
 * está velha — atualize. Enquanto isso, ela também funciona como guarda: a
 * chave não muda sozinha.
 */
const CHAVE_PUBLICA =
  "t9dXRhHHo3yDEj5pVDYz0frf7q6bMKyMRmxxCPIPp3RCplBfXRxqlC6ZpiWmOqj4L63qEaeUOtrCI8P0VMUgo6iIga2ri9ogaHFs0WIIywSMg0q7RmBfybe1E5XJcfC4IW3alNqym0tXoAKkzvfEjZxV6bE0oG2zJrNNYmUCKZyV0KZ3JS8Votf9EAWWYdiDkMkpbMdPggfh1EqHlVkMiTady6jOR3hyzGEHrIz2Ret0xHKMbiqkr9HS1JhNHDX9";

function assinar(corpo: string): string {
  return crypto
    .createHmac("sha256", CHAVE_PUBLICA)
    .update(Buffer.from(corpo, "utf8"))
    .digest("base64");
}

describe("verifyWebhookSecret", () => {
  const SEGREDO = "segredo-do-webhook";
  const original = process.env.ABACATEPAY_WEBHOOK_SECRET;

  beforeEach(() => {
    process.env.ABACATEPAY_WEBHOOK_SECRET = SEGREDO;
  });

  afterEach(() => {
    if (original === undefined) delete process.env.ABACATEPAY_WEBHOOK_SECRET;
    else process.env.ABACATEPAY_WEBHOOK_SECRET = original;
  });

  const url = (qs: string) => `https://gasolinha.app/api/billing/webhook${qs}`;

  test("segredo correto na query autentica", () => {
    assert.equal(verifyWebhookSecret(url(`?webhookSecret=${SEGREDO}`)), true);
  });

  test("sem a variável de ambiente configurada, nada passa", () => {
    delete process.env.ABACATEPAY_WEBHOOK_SECRET;
    assert.equal(verifyWebhookSecret(url(`?webhookSecret=${SEGREDO}`)), false);
  });

  test("query sem o parâmetro é rejeitada", () => {
    assert.equal(verifyWebhookSecret(url("")), false);
    assert.equal(verifyWebhookSecret(url("?event=paid")), false);
  });

  test("segredo errado do mesmo tamanho é rejeitado", () => {
    const errado = "x".repeat(SEGREDO.length);
    assert.equal(errado.length, SEGREDO.length);
    assert.equal(verifyWebhookSecret(url(`?webhookSecret=${errado}`)), false);
  });

  // timingSafeEqual lança se os buffers têm tamanhos diferentes. A guarda de
  // comprimento em lib/abacate.ts é o que transforma isso em `false` em vez de
  // um 500 no handler do webhook.
  test("segredo de tamanho diferente é rejeitado sem lançar", () => {
    assert.equal(verifyWebhookSecret(url("?webhookSecret=x")), false);
    assert.equal(
      verifyWebhookSecret(url(`?webhookSecret=${SEGREDO}${SEGREDO}`)),
      false
    );
  });

  test("outros parâmetros na query não atrapalham", () => {
    assert.equal(
      verifyWebhookSecret(url(`?event=billing.paid&webhookSecret=${SEGREDO}`)),
      true
    );
  });
});

describe("verifyWebhookSignature", () => {
  const corpo = '{"event":"billing.paid","data":{"id":"bill_123"}}';

  test("assinatura correta do corpo cru é aceita", () => {
    assert.equal(verifyWebhookSignature(corpo, assinar(corpo)), true);
  });

  test("header ausente é rejeitado", () => {
    assert.equal(verifyWebhookSignature(corpo, null), false);
    assert.equal(verifyWebhookSignature(corpo, ""), false);
  });

  test("corpo alterado invalida a assinatura", () => {
    const assinatura = assinar(corpo);
    const adulterado = corpo.replace("bill_123", "bill_124");

    assert.equal(adulterado.length, corpo.length);
    assert.equal(verifyWebhookSignature(adulterado, assinatura), false);
  });

  /**
   * A regressão que o comentário em lib/abacate.ts avisa: o corpo precisa ser o
   * texto exato recebido. Se o handler fizer JSON.parse e re-serializar antes de
   * verificar, o hash muda e todo webhook legítimo passa a ser rejeitado.
   */
  test("corpo re-serializado não bate com a assinatura do corpo original", () => {
    const assinatura = assinar(corpo);
    const reserializado = JSON.stringify(JSON.parse(corpo), null, 2);

    assert.notEqual(reserializado, corpo);
    assert.equal(verifyWebhookSignature(reserializado, assinatura), false);
  });

  test("assinatura de tamanho diferente é rejeitada sem lançar", () => {
    assert.equal(verifyWebhookSignature(corpo, "abc"), false);
    assert.equal(verifyWebhookSignature(corpo, assinar(corpo) + "=="), false);
  });

  test("assinatura de outro corpo não serve", () => {
    const outro = '{"event":"billing.paid","data":{"id":"bill_999"}}';
    assert.equal(verifyWebhookSignature(corpo, assinar(outro)), false);
  });

  test("corpo com acento é tratado como UTF-8", () => {
    const comAcento = '{"description":"Assinatura Básica — Gasolinha"}';
    assert.equal(verifyWebhookSignature(comAcento, assinar(comAcento)), true);
  });
});
