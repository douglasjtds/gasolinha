import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { verifyWebhookSecret, verifyWebhookSignature } from "@/lib/abacate";
import { createAdminClient } from "@/lib/supabase/admin";
import { creditPayment, revokePayment } from "@/lib/billing";

/**
 * Webhook do AbacatePay.
 *
 * Regras de entrega deles que moldam este handler:
 *   - entregue = qualquer 2xx em até 30s; o corpo da resposta é ignorado;
 *   - até 7 tentativas em ~18h, retentando em 5xx, 408, 429 e timeout;
 *   - 410 Gone DESATIVA o webhook — nunca retornar 410;
 *   - evento desconhecido responde 200, não 4xx: ignorar não é erro.
 *
 * Esta rota está fora do matcher do proxy.ts de propósito — não tem cookie de
 * sessão e não deve pagar um getUser() por entrega.
 */
export async function POST(request: Request) {
  // Precisa ser o texto exato recebido: re-serializar com JSON.stringify quebra
  // o HMAC.
  const rawBody = await request.text();

  if (!verifyWebhookSecret(request.url)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  if (!verifyWebhookSignature(rawBody, request.headers.get("x-webhook-signature"))) {
    return NextResponse.json({ error: "invalid_signature" }, { status: 401 });
  }

  let event: { id?: string; event?: string; data?: Record<string, unknown> };
  try {
    event = JSON.parse(rawBody);
  } catch {
    // Corpo ilegível não melhora em retentativa.
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const eventId = event.id;
  const eventName = event.event;
  if (!eventId || !eventName) {
    return NextResponse.json({ error: "missing_fields" }, { status: 400 });
  }

  const admin = createAdminClient();

  // Primeira camada de idempotência: toda retentativa automática do mesmo
  // evento chega com este mesmo id. Conflito = já processado.
  //
  // A marca é gravada ANTES do processamento para que duas entregas simultâneas
  // não processem em paralelo — e removida no catch, senão uma falha
  // transitória faria a retentativa cair no dedupe e o pagamento se perderia.
  const { error: dedupeError } = await admin
    .from("webhook_events")
    .insert({ id: eventId, event: eventName, payload: event });

  if (dedupeError) {
    if (dedupeError.code === "23505") {
      return NextResponse.json({ ok: true, deduped: true });
    }
    Sentry.captureException(dedupeError, { tags: { area: "billing_webhook" } });
    return NextResponse.json({ error: "processing_failed" }, { status: 500 });
  }

  try {
    // O id da cobrança vem em data.pixQrCode.id ou data.id dependendo do
    // formato; aceitamos os dois para não depender de uma forma só.
    const data = (event.data ?? {}) as Record<string, unknown>;
    const nested = (data.pixQrCode ?? data.transparent ?? {}) as Record<string, unknown>;
    const chargeId =
      (typeof nested.id === "string" ? nested.id : undefined) ??
      (typeof data.id === "string" ? data.id : undefined);

    switch (eventName) {
      case "transparent.completed":
        if (chargeId) await creditPayment(admin, chargeId);
        break;

      case "transparent.refunded":
        if (chargeId) await revokePayment(admin, chargeId);
        break;

      default:
        // Gravado em webhook_events acima; nada a fazer.
        break;
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    Sentry.captureException(error, {
      tags: { area: "billing_webhook", event: eventName },
    });

    // Libera a marca de dedupe para que a retentativa possa reprocessar.
    // Sem isto, uma falha transitória (rede, timeout do banco) viraria perda
    // permanente do pagamento: o AbacatePay retentaria e nós responderíamos
    // "já processado" para algo que nunca foi.
    await admin.from("webhook_events").delete().eq("id", eventId);

    // 500 para que o AbacatePay retente. Reprocessar é seguro: creditPayment
    // só age na transição pending -> paid.
    return NextResponse.json({ error: "processing_failed" }, { status: 500 });
  }
}
