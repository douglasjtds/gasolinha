import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createPixCharge, isAbacateConfigured } from "@/lib/abacate";
import { planPriceCents } from "@/lib/billing";
import { PLANS, isPayablePlan } from "@/lib/plans";

/**
 * Cria a cobrança Pix de um ciclo e devolve o QR para o app renderizar.
 *
 * O valor vem sempre de lib/plans.ts, nunca do corpo da requisição — o cliente
 * escolhe o plano, não o preço.
 */
export async function POST(request: Request) {
  try {
    if (!isAbacateConfigured()) {
      return NextResponse.json(
        { error: "billing_unavailable" },
        { status: 503 }
      );
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    let body: { plan?: unknown };
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "invalid_json" }, { status: 400 });
    }

    if (!isPayablePlan(body.plan)) {
      return NextResponse.json({ error: "invalid_plan" }, { status: 400 });
    }

    const plan = body.plan;
    const amountCents = planPriceCents(plan);

    const { data: profile } = await supabase
      .from("profiles")
      .select("name")
      .eq("id", user.id)
      .single();

    const charge = await createPixCharge({
      amountCents,
      description: `Gasolinha — plano ${PLANS[plan].name} (1 mês)`,
      customer: {
        name: profile?.name ?? undefined,
        email: user.email ?? undefined,
      },
      metadata: { userId: user.id, plan },
    });

    // Gravado com service role: a RLS de payments só concede SELECT ao cliente,
    // porque todo write de billing é nosso. É esta linha que o webhook encontra
    // depois, por abacate_id.
    const admin = createAdminClient();
    const { error: insertError } = await admin.from("payments").insert({
      user_id: user.id,
      abacate_id: charge.id,
      plan,
      amount_cents: amountCents,
      status: "pending",
      expires_at: charge.expiresAt,
    });

    if (insertError) throw insertError;

    return NextResponse.json({
      abacateId: charge.id,
      brCode: charge.brCode,
      brCodeBase64: charge.brCodeBase64,
      amountCents,
      plan,
      expiresAt: charge.expiresAt,
    });
  } catch (error) {
    Sentry.captureException(error, { tags: { area: "billing_checkout" } });
    return NextResponse.json({ error: "checkout_failed" }, { status: 500 });
  }
}
