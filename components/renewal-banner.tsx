"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, Clock } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { BILLING_ENABLED } from "@/lib/billing-enabled";
import { isPayablePlan, type PayablePlan } from "@/lib/plans";

/**
 * Aviso de vencimento da assinatura.
 *
 * A cobrança Pix por ciclo não é automática: o usuário precisa pagar de novo a
 * cada mês. Como o projeto ainda não envia e-mail transacional, este banner é o
 * ÚNICO lembrete que existe — é ele que segura a renovação. Some quando não há
 * nada a avisar.
 */

const WARN_WITHIN_DAYS = 5;

type State = {
  plan: PayablePlan;
  expiresAt: Date;
  expired: boolean;
} | null;

export function RenewalBanner() {
  const [state, setState] = useState<State>(null);

  useEffect(() => {
    if (!BILLING_ENABLED) return;

    let cancelled = false;

    async function check() {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;

      const { data } = await supabase
        .from("profiles")
        .select("plan, plan_expires_at")
        .eq("id", user.id)
        .single();

      if (cancelled || !data?.plan_expires_at || !isPayablePlan(data.plan)) return;

      const expiresAt = new Date(data.plan_expires_at);
      if (Number.isNaN(expiresAt.getTime())) return;

      const msLeft = expiresAt.getTime() - Date.now();
      const daysLeft = msLeft / (1000 * 60 * 60 * 24);

      if (daysLeft > WARN_WITHIN_DAYS) return;

      setState({ plan: data.plan, expiresAt, expired: msLeft <= 0 });
    }

    // Em falha de rede o banner simplesmente não aparece nesta visita e é
    // checado de novo na próxima. O catch só evita a rejeição não tratada.
    check().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (!state) return null;

  const dateLabel = state.expiresAt.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "long",
  });

  return (
    <div
      className={`flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
        state.expired
          ? "border-destructive/30 bg-destructive/5"
          : "border-secondary/40 bg-secondary/10"
      }`}
    >
      <div className="flex items-start gap-3">
        {state.expired ? (
          <AlertCircle className="mt-0.5 size-5 shrink-0 text-destructive" />
        ) : (
          <Clock className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
        )}
        <div className="text-sm">
          <p className="font-medium">
            {state.expired
              ? "Sua assinatura venceu"
              : `Sua assinatura vence em ${dateLabel}`}
          </p>
          <p className="text-muted-foreground">
            {state.expired
              ? "Renove para voltar a ter acesso ao seu plano."
              : "O pagamento por Pix não é automático — renove para não perder o acesso."}
          </p>
        </div>
      </div>
      <Button
        size="sm"
        className="shrink-0"
        render={<Link href={`/assinatura?plano=${state.plan}`} />}
      >
        Renovar
      </Button>
    </div>
  );
}
