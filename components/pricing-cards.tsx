"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getCurrentUser } from "@/lib/supabase-result";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  PLANS,
  PLAN_ORDER,
  PUBLIC_PLANS,
  isPayablePlan,
  type Plan,
} from "@/lib/plans";
import { BILLING_ENABLED } from "@/lib/billing-enabled";

type PricingCardsProps = {
  /** When provided, renders the logged-in variant with current plan highlighted. */
  currentPlan?: Plan;
};

export function PricingCards({ currentPlan }: PricingCardsProps) {
  const router = useRouter();
  const [interestPlan, setInterestPlan] = useState<Plan | null>(null);
  const [submittedPlans, setSubmittedPlans] = useState<Set<Plan>>(new Set());

  const currentIndex = currentPlan ? PLAN_ORDER.indexOf(currentPlan) : -1;

  // Com billing ligado, o upgrade leva ao pagamento. Desligado, cai no fluxo
  // antigo de registrar interesse — ver lib/billing-enabled.ts.
  const handleUpgrade = (targetPlan: Plan) => {
    if (BILLING_ENABLED && isPayablePlan(targetPlan)) {
      router.push(`/assinatura?plano=${targetPlan}`);
      return;
    }
    void handleInterest(targetPlan);
  };

  const handleInterest = async (targetPlan: Plan) => {
    setInterestPlan(targetPlan);
    try {
      const supabase = createClient();
      // Falha de rede lança e cai no toast de erro, em vez de sair em
      // silêncio (getUser) ou mostrar sucesso sem ter gravado nada (insert).
      const user = await getCurrentUser(supabase);
      if (!user) return;

      const { error } = await supabase.from("upgrade_interests").insert({
        user_id: user.id,
        plan_interest: targetPlan,
      });
      if (error) throw error;

      setSubmittedPlans((prev) => {
        const next = new Set(prev);
        next.add(targetPlan);
        return next;
      });
      toast.success(
        "Interesse registrado! Avisaremos quando os planos estiverem disponíveis."
      );
    } catch {
      toast.error("Erro ao registrar interesse. Tente novamente.");
    } finally {
      setInterestPlan(null);
    }
  };

  return (
    <div className="grid gap-4 md:grid-cols-3 md:gap-6">
      {PUBLIC_PLANS.map((planId) => {
        const plan = PLANS[planId];
        const planIndex = PLAN_ORDER.indexOf(planId);
        const isCurrent = currentPlan === planId;
        const isDowngrade =
          currentPlan !== undefined && planIndex < currentIndex;
        const isUpgrade =
          currentPlan !== undefined && planIndex > currentIndex;
        const alreadySubmitted = submittedPlans.has(planId);
        const isSubmitting = interestPlan === planId;

        return (
          <div
            key={plan.id}
            className={`relative flex flex-col rounded-xl border bg-background p-6 ${
              isCurrent
                ? "border-2 border-primary shadow-lg shadow-primary/10"
                : plan.popular && !currentPlan
                  ? "border-2 border-primary shadow-lg shadow-primary/10 md:-translate-y-2"
                  : "border-border"
            }`}
          >
            {isCurrent && (
              <Badge className="absolute -top-2.5 left-1/2 -translate-x-1/2">
                Seu plano atual
              </Badge>
            )}
            {!currentPlan && plan.popular && (
              <Badge className="absolute -top-2.5 left-1/2 -translate-x-1/2">
                Mais popular
              </Badge>
            )}

            <h3 className="text-lg font-semibold">{plan.name}</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {plan.description}
            </p>

            <div className="mt-4">
              <span className="text-3xl font-bold tabular-nums">
                {plan.priceLabel}
              </span>
              {plan.period && (
                <span className="text-sm text-muted-foreground">
                  {plan.period}
                </span>
              )}
            </div>

            <ul className="mt-6 flex flex-1 flex-col gap-2.5">
              {plan.features.map((f) => (
                <li
                  key={f.label}
                  className="flex items-center gap-2 text-sm"
                >
                  {f.included ? (
                    <Check className="size-4 shrink-0 text-primary" />
                  ) : (
                    <X className="size-4 shrink-0 text-muted-foreground/50" />
                  )}
                  <span
                    className={f.included ? "" : "text-muted-foreground/60"}
                  >
                    {f.label}
                  </span>
                </li>
              ))}
            </ul>

            {/* CTA */}
            <div className="mt-6">
              {currentPlan === undefined ? (
                // Landing page: link to signup
                <Button
                  className="w-full"
                  variant={plan.popular ? "default" : "outline"}
                  render={<Link href="/signup" />}
                >
                  {planId === "free" ? "Começar grátis" : "Registrar interesse"}
                </Button>
              ) : isCurrent ? (
                <Button className="w-full" variant="outline" disabled>
                  Plano atual
                </Button>
              ) : isDowngrade ? (
                <Button className="w-full" variant="outline" disabled>
                  Plano inferior
                </Button>
              ) : alreadySubmitted && !BILLING_ENABLED ? (
                <Button className="w-full" variant="outline" disabled>
                  <Check className="size-4 mr-1" />
                  Interesse registrado
                </Button>
              ) : (
                <Button
                  className="w-full"
                  variant={isUpgrade ? "default" : "outline"}
                  onClick={() => handleUpgrade(planId)}
                  disabled={isSubmitting}
                >
                  {isSubmitting
                    ? "Registrando..."
                    : BILLING_ENABLED
                      ? "Assinar"
                      : "Fazer upgrade"}
                </Button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
