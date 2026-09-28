import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Cancela a assinatura.
 *
 * Não há chamada ao AbacatePay: no modelo de cobrança por ciclo não existe
 * mandato armazenado do lado deles, então cancelar é simplesmente parar de
 * oferecer a próxima cobrança.
 *
 * profiles.plan e plan_expires_at ficam intactos de propósito — o usuário pagou
 * o mês e usa o mês. Quando a data vence, effective_plan() devolve 'free'
 * sozinha e os triggers de limite passam a aplicar o plano grátis.
 */
export async function POST() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    const admin = createAdminClient();

    const { data: subscription, error } = await admin
      .from("subscriptions")
      .update({
        status: "canceled",
        canceled_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", user.id)
      .select("current_period_end")
      .maybeSingle();

    if (error) throw error;

    if (!subscription) {
      return NextResponse.json({ error: "no_subscription" }, { status: 404 });
    }

    return NextResponse.json({
      ok: true,
      accessUntil: subscription.current_period_end,
    });
  } catch (error) {
    Sentry.captureException(error, { tags: { area: "billing_cancel" } });
    return NextResponse.json({ error: "cancel_failed" }, { status: 500 });
  }
}
