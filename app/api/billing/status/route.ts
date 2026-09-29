import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkPixCharge, isAbacateConfigured } from "@/lib/abacate";
import { creditPayment } from "@/lib/billing";

/**
 * Status de uma cobrança, para o polling da tela de pagamento.
 *
 * Além de ler o nosso ledger, consulta o AbacatePay quando a cobrança ainda
 * está pendente e credita se já constar paga lá. Isso torna o webhook um
 * caminho rápido, não um ponto único de falha: se uma entrega se perder, o
 * próprio usuário aguardando na tela destrava o crédito.
 */
export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    const abacateId = new URL(request.url).searchParams.get("id");
    if (!abacateId) {
      return NextResponse.json({ error: "missing_id" }, { status: 400 });
    }

    // RLS garante que só a própria cobrança é visível.
    const { data: payment } = await supabase
      .from("payments")
      .select("abacate_id, status, plan")
      .eq("abacate_id", abacateId)
      .maybeSingle();

    if (!payment) {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }

    if (payment.status === "pending" && isAbacateConfigured()) {
      try {
        const remote = await checkPixCharge(abacateId);
        if (remote.status === "PAID") {
          const admin = createAdminClient();
          await creditPayment(admin, abacateId);
          return NextResponse.json({ status: "paid", plan: payment.plan });
        }
      } catch (error) {
        // Consulta remota é oportunista: se falhar, o webhook ainda resolve.
        Sentry.captureException(error, {
          tags: { area: "billing_status_reconcile" },
        });
      }
    }

    return NextResponse.json({ status: payment.status, plan: payment.plan });
  } catch (error) {
    Sentry.captureException(error, { tags: { area: "billing_status" } });
    return NextResponse.json({ error: "status_failed" }, { status: 500 });
  }
}
