"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { getCurrentUser } from "@/lib/supabase-result";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  Infinity,
  BarChart3,
  Car,
  Sparkles,
  ArrowLeft,
  Check,
  Mail,
  MessageCircle,
} from "lucide-react";
import {
  PLANS,
  ENTERPRISE_MAILTO,
  ENTERPRISE_WHATSAPP_URL,
  isPayablePlan,
  type Plan,
} from "@/lib/plans";
import { BILLING_ENABLED } from "@/lib/billing-enabled";

const benefits = [
  {
    icon: Infinity,
    label: "Mais abastecimentos",
    description: "Registre mais sem se preocupar com limites",
  },
  {
    icon: Car,
    label: "Mais veículos",
    description: "Controle toda a sua frota",
  },
  {
    icon: BarChart3,
    label: "Relatórios avançados",
    description: "Gráficos de consumo e tendências",
  },
];

type UpsellScreenProps = {
  type: "vehicle" | "refuel" | "maintenance";
  backHref: string;
  usageCount: number;
  usageLimit: number;
  currentPlan: Plan;
  targetPlan: Plan | null;
};

export function UpsellScreen({
  type,
  backHref,
  usageCount,
  usageLimit,
  currentPlan,
  targetPlan,
}: UpsellScreenProps) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const currentPlanName = PLANS[currentPlan].name;
  const targetPlanName = targetPlan ? PLANS[targetPlan].name : null;
  const isEnterpriseTarget = targetPlan === "enterprise";

  const title =
    type === "vehicle"
      ? "Você atingiu o limite de veículos"
      : type === "maintenance"
      ? usageLimit === 0
        ? "Manutenções estão disponíveis nos planos pagos"
        : "Você atingiu o limite de manutenções"
      : "Você atingiu o limite de abastecimentos";

  const subtitle =
    type === "vehicle"
      ? `Seu plano ${currentPlanName} permite ${usageLimit} ${
          usageLimit === 1 ? "veículo" : "veículos"
        }.`
      : type === "maintenance"
      ? usageLimit === 0
        ? `Seu plano ${currentPlanName} não inclui registro de manutenções.`
        : `Seu plano ${currentPlanName} permite ${usageLimit} manutenções por veículo.`
      : `Seu plano ${currentPlanName} permite ${usageLimit} abastecimentos por veículo.`;

  // Com billing ligado, o CTA leva ao pagamento. Desligado, registra interesse
  // como antes — ver lib/billing-enabled.ts.
  const handleUpgrade = () => {
    if (BILLING_ENABLED && isPayablePlan(targetPlan)) {
      router.push(`/assinatura?plano=${targetPlan}`);
      return;
    }
    void handleInterest();
  };

  const handleInterest = async () => {
    if (!targetPlan || isEnterpriseTarget) return;
    setSubmitting(true);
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

      setSubmitted(true);
      toast.success(
        "Interesse registrado! Avisaremos quando os planos estiverem disponíveis."
      );
    } catch {
      toast.error("Erro ao registrar interesse. Tente novamente.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center py-12 text-center max-w-sm mx-auto">
      {/* Icon */}
      <div className="rounded-full bg-primary/10 p-4 mb-5">
        <Sparkles className="size-8 text-primary" />
      </div>

      {/* Title */}
      <h2 className="text-xl font-semibold text-foreground mb-2">{title}</h2>
      <p className="text-sm text-muted-foreground mb-1">{subtitle}</p>

      {/* Usage counter */}
      {usageLimit > 0 && (
        <div className="flex items-center gap-2 mb-6">
          <div className="flex gap-1">
            {Array.from({ length: Math.min(usageLimit, 10) }).map((_, i) => (
              <div
                key={i}
                className={`size-2 rounded-full ${
                  i < usageCount ? "bg-primary" : "bg-muted"
                }`}
              />
            ))}
          </div>
          <span className="text-xs text-muted-foreground tabular-nums">
            {usageCount} de {usageLimit}
          </span>
        </div>
      )}
      {usageLimit === 0 && <div className="mb-6" />}

      {/* Benefits */}
      {targetPlanName && (
        <div className="w-full rounded-2xl border border-border bg-card p-5 mb-6">
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-4">
            Desbloqueie com o plano {targetPlanName}
          </p>
          <div className="space-y-4">
            {benefits.map((benefit) => {
              const Icon = benefit.icon;
              return (
                <div
                  key={benefit.label}
                  className="flex items-start gap-3 text-left"
                >
                  <div className="rounded-lg bg-primary/10 p-1.5 mt-0.5">
                    <Icon className="size-4 text-primary" />
                  </div>
                  <div>
                    <p className="text-sm font-medium">{benefit.label}</p>
                    <p className="text-xs text-muted-foreground">
                      {benefit.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Report preview (blurred) */}
      <div className="w-full rounded-2xl border border-border bg-card p-5 mb-6 relative overflow-hidden">
        <div className="blur-sm select-none pointer-events-none">
          <p className="text-xs font-medium text-muted-foreground mb-3">
            Relatório mensal
          </p>
          <div className="flex justify-between items-end gap-2 h-16">
            {[40, 65, 50, 80, 60, 75, 55].map((h, i) => (
              <div
                key={i}
                className="flex-1 rounded-t bg-primary/60"
                style={{ height: `${h}%` }}
              />
            ))}
          </div>
          <div className="flex justify-between mt-2 text-[10px] text-muted-foreground">
            <span>Jan</span>
            <span>Fev</span>
            <span>Mar</span>
            <span>Abr</span>
            <span>Mai</span>
            <span>Jun</span>
            <span>Jul</span>
          </div>
        </div>
        <div className="absolute inset-0 flex items-center justify-center bg-card/60">
          <span className="text-xs font-medium text-muted-foreground bg-card border border-border rounded-full px-3 py-1">
            {targetPlanName
              ? `Disponível no plano ${targetPlanName}`
              : "Em breve"}
          </span>
        </div>
      </div>

      {/* CTAs */}
      <div className="w-full space-y-3">
        {isEnterpriseTarget ? (
          <>
            <Button
              className="w-full py-3 h-auto rounded-xl text-sm font-medium active:scale-[0.98] transition-all"
              render={<a href={ENTERPRISE_MAILTO} />}
            >
              <Mail className="size-4 mr-2" />
              Fale com a gente por email
            </Button>
            <Button
              variant="outline"
              className="w-full py-3 h-auto rounded-xl text-sm font-medium"
              render={
                <a
                  href={ENTERPRISE_WHATSAPP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                />
              }
            >
              <MessageCircle className="size-4 mr-2" />
              WhatsApp
            </Button>
          </>
        ) : submitted ? (
          <div className="flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200">
            <Check className="size-4" />
            <span className="text-sm font-medium">Interesse registrado!</span>
          </div>
        ) : (
          targetPlanName && (
            <Button
              onClick={handleUpgrade}
              disabled={submitting}
              className="w-full py-3 h-auto rounded-xl text-sm font-medium active:scale-[0.98] transition-all"
            >
              {submitting
                ? "Registrando..."
                : BILLING_ENABLED
                  ? `Assinar o plano ${targetPlanName}`
                  : `Tenho interesse no plano ${targetPlanName}`}
            </Button>
          )
        )}
        <Button
          variant="ghost"
          className="w-full text-sm text-muted-foreground"
          render={<Link href={backHref} />}
        >
          <ArrowLeft className="size-4 mr-1" />
          Voltar
        </Button>
      </div>
    </div>
  );
}
