import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PLANS, type PayablePlan } from "@/lib/plans";

/**
 * Efeito de um pagamento confirmado: crédito de um ciclo.
 *
 * Precisa de service role: mexe em profiles.plan, que o trigger
 * protect_profile_plan bloqueia para o cliente.
 *
 * Idempotência em duas camadas, e as duas são necessárias:
 *   - webhook_events.id descarta reentrega do MESMO evento (retry automático,
 *     até 7 tentativas em ~18h, sempre com o mesmo id);
 *   - a transição pending -> paid, dentro da função SQL, descarta o reenvio
 *     MANUAL pelo painel, que gera um id novo e escaparia da primeira camada.
 *
 * Retorna false quando não havia nada a fazer (pagamento já creditado).
 */
export async function creditPayment(
  admin: SupabaseClient,
  abacateId: string
): Promise<boolean> {
  // A lógica vive em public.credit_payment() (supabase/schema.sql §8) e não
  // aqui porque é dinheiro: marcar o pagamento, estender a assinatura e promover
  // o profile precisam ser uma transação só. Em três chamadas separadas daqui,
  // uma falha no meio deixaria o pagamento marcado como pago sem a assinatura
  // estendida — e a retentativa do webhook veria "já creditado" e nunca
  // corrigiria. Dentro da função, qualquer falha desfaz tudo e a retentativa
  // reprocessa do zero.
  const { data, error } = await admin.rpc("credit_payment", {
    p_abacate_id: abacateId,
  });

  if (error) throw error;
  return data === true;
}

/**
 * Estorno: devolve a conta para o free imediatamente.
 *
 * Diferente do cancelamento (que preserva o acesso até o fim do período pago),
 * aqui o dinheiro voltou — não há período pago a honrar.
 */
export async function revokePayment(
  admin: SupabaseClient,
  abacateId: string
): Promise<boolean> {
  const { data: payment, error } = await admin
    .from("payments")
    .select("id, user_id, status")
    .eq("abacate_id", abacateId)
    .maybeSingle();

  if (error) throw error;
  if (!payment || payment.status === "refunded") return false;

  await admin
    .from("payments")
    .update({ status: "refunded" })
    .eq("id", payment.id);

  await admin
    .from("subscriptions")
    .update({ status: "canceled", canceled_at: new Date().toISOString() })
    .eq("user_id", payment.user_id);

  await admin
    .from("profiles")
    .update({ plan: "free", plan_expires_at: null })
    .eq("id", payment.user_id);

  return true;
}

export function planPriceCents(plan: PayablePlan): number {
  const price = PLANS[plan].priceCents;
  if (price === null) {
    throw new Error(`Plano ${plan} não tem preço configurado em lib/plans.ts.`);
  }
  return price;
}
