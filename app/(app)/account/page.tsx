"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Badge } from "@/components/ui/badge";
import { PricingCards } from "@/components/pricing-cards";
import { EnterpriseBanner } from "@/components/enterprise-banner";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { PLANS, isUnlimited, getEffectivePlan, type Plan } from "@/lib/plans";
import { BILLING_ENABLED } from "@/lib/billing-enabled";
import { Crown } from "lucide-react";
import { LoadErrorState } from "@/components/load-error";
import { dataOrThrow, maybeOrThrow, getCurrentUser } from "@/lib/supabase-result";
import { ProfileCard, type ProfileInfo } from "@/components/account/profile-card";
import { PasswordSection } from "@/components/account/password-section";
import { hasPasswordLogin } from "@/lib/password";

type SubscriptionInfo = {
  status: "pending" | "active" | "past_due" | "canceled";
  currentPeriodEnd: string | null;
};

function formatDate(value: string) {
  return new Date(value).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

type VehicleUsage = {
  id: string;
  model: string;
  nickname: string | null;
  refuelCount: number;
};

type SoldVehicle = {
  id: string;
  model: string;
  nickname: string | null;
  soldAt: string;
};

type AccountData = {
  profile: ProfileInfo;
  hasPassword: boolean;
  plan: Plan;
  vehicles: VehicleUsage[];
  soldVehicles: SoldVehicle[];
  subscription: SubscriptionInfo | null;
};

export default function AccountPage() {
  const router = useRouter();
  const [data, setData] = useState<AccountData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [canceling, setCanceling] = useState(false);

  const handleCancel = async () => {
    setCanceling(true);
    try {
      const response = await fetch("/api/billing/cancel", { method: "POST" });
      if (!response.ok) throw new Error("cancel failed");
      const body = await response.json();
      setData((prev) =>
        prev && prev.subscription
          ? {
              ...prev,
              subscription: { ...prev.subscription, status: "canceled" },
            }
          : prev
      );
      toast.success(
        body.accessUntil
          ? `Assinatura cancelada. Seu acesso continua até ${formatDate(body.accessUntil)}.`
          : "Assinatura cancelada."
      );
    } catch {
      toast.error("Não foi possível cancelar. Tente novamente.");
    } finally {
      setCanceling(false);
    }
  };

  useEffect(() => {
    let cancelled = false;

    async function fetchData() {
      setLoadError(false);
      setLoading(true);

      try {
        const supabase = createClient();
        const user = await getCurrentUser(supabase);
        if (!user) {
          router.push("/login");
          return;
        }

        const [profileRes, vehiclesRes, soldRes, subscriptionRes] = await Promise.all([
          supabase
            .from("profiles")
            .select("name, avatar_path, plan, plan_expires_at")
            .eq("id", user.id)
            .single(),
          supabase
            .from("vehicles")
            .select("id, model, nickname, refuels(count)")
            .eq("user_id", user.id)
            .eq("is_active", true)
            // Herdados de transferência não contam no limite do plano.
            .is("refuels.inherited_from_transfer_id", null)
            .order("created_at", { ascending: true }),
          // Vendidos ficam inativos (não contam no plano), só para consulta.
          supabase
            .from("vehicles")
            .select("id, model, nickname, sold_at")
            .eq("user_id", user.id)
            .not("sold_at", "is", null)
            .order("sold_at", { ascending: false }),
          supabase
            .from("subscriptions")
            .select("status, current_period_end")
            .eq("user_id", user.id)
            .maybeSingle(),
        ]);

        // Todos obrigatórios. Antes, um perfil que falhava mostrava plano
        // Grátis e cards de upgrade para assinante; uma assinatura que falhava
        // escondia a data de renovação e o botão de cancelar.
        const profile = dataOrThrow(profileRes);
        const vehicleRows = dataOrThrow(vehiclesRes);
        const soldRows = dataOrThrow(soldRes);
        // maybeSingle: sem assinatura é data null sem erro — resultado válido.
        const subscription = maybeOrThrow(subscriptionRes);
        if (cancelled) return;

        // Plano efetivo, não profiles.plan cru: uma assinatura vencida ainda tem
        // plan='pro' na linha, mas os triggers já aplicam free. A tela precisa
        // mostrar o que vale de verdade.
        const plan: Plan = getEffectivePlan(profile.plan, profile.plan_expires_at);

        const vehicles: VehicleUsage[] = vehicleRows.map(
          (v: {
            id: string;
            model: string;
            nickname: string | null;
            refuels: { count: number }[];
          }) => ({
            id: v.id,
            model: v.model,
            nickname: v.nickname,
            refuelCount: v.refuels?.[0]?.count ?? 0,
          })
        );

        setData({
          profile: {
            userId: user.id,
            name: profile.name || user.email || "",
            email: user.email || "",
            avatarPath: profile.avatar_path,
            metadata: user.user_metadata ?? {},
          },
          hasPassword: hasPasswordLogin(user),
          plan,
          vehicles,
          soldVehicles: soldRows.map(
            (v: {
              id: string;
              model: string;
              nickname: string | null;
              sold_at: string;
            }) => ({
              id: v.id,
              model: v.model,
              nickname: v.nickname,
              soldAt: v.sold_at,
            })
          ),
          subscription: subscription
            ? {
                status: subscription.status,
                currentPeriodEnd: subscription.current_period_end,
              }
            : null,
        });
        setLoading(false);
      } catch {
        if (cancelled) return;
        setLoadError(true);
        setLoading(false);
      }
    }

    fetchData();
    return () => {
      cancelled = true;
    };
  }, [router, attempt]);

  if (loadError) {
    return <LoadErrorState onRetry={() => setAttempt((a) => a + 1)} />;
  }

  if (loading || !data) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="size-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  const config = PLANS[data.plan];
  const vehicleLimit = config.vehicleLimit;
  const refuelLimit = config.refuelLimitPerVehicle;
  const vehicleCount = data.vehicles.length;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* User info */}
      <div>
        <h1 className="text-xl font-semibold">Minha conta</h1>
        <div className="mt-4">
          <ProfileCard
            profile={data.profile}
            onChange={(patch) =>
              setData((prev) =>
                prev ? { ...prev, profile: { ...prev.profile, ...patch } } : prev
              )
            }
          />
        </div>
      </div>

      <PasswordSection email={data.profile.email} hasPassword={data.hasPassword} />

      {/* Current plan usage */}
      <div>
        <h2 className="text-base font-semibold">Seu plano</h2>
        <div className="mt-3 rounded-2xl border border-border bg-card p-5">
          <div className="flex items-center gap-2 mb-4">
            <Crown className="size-5 text-primary" />
            <span className="text-sm font-medium">Plano atual</span>
            <Badge className="text-[10px] uppercase">{config.name}</Badge>
          </div>

          {BILLING_ENABLED && data.subscription?.currentPeriodEnd && (
            <div className="mb-4 rounded-xl border border-border bg-muted/30 p-3 text-sm">
              {data.subscription.status === "canceled" ? (
                <p className="text-muted-foreground">
                  Assinatura cancelada. Seu acesso ao plano {config.name}{" "}
                  continua até{" "}
                  <span className="font-medium text-foreground">
                    {formatDate(data.subscription.currentPeriodEnd)}
                  </span>
                  .
                </p>
              ) : (
                <p className="text-muted-foreground">
                  Renova em{" "}
                  <span className="font-medium text-foreground">
                    {formatDate(data.subscription.currentPeriodEnd)}
                  </span>
                  . O Pix não é automático — avisamos aqui quando chegar a hora.
                </p>
              )}
            </div>
          )}

          <div className="space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Veículos</span>
              <span className="font-medium tabular-nums">
                {isUnlimited(vehicleLimit)
                  ? `${vehicleCount} cadastrado${vehicleCount === 1 ? "" : "s"}`
                  : `${vehicleCount} de ${vehicleLimit}`}
              </span>
            </div>

            {data.vehicles.length > 0 && (
              <div className="pt-2 border-t border-border space-y-2">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Abastecimentos por veículo
                </p>
                {data.vehicles.map((v) => (
                  <div
                    key={v.id}
                    className="flex items-center justify-between text-sm"
                  >
                    <span className="text-foreground truncate">
                      {v.model}
                      {v.nickname && (
                        <span className="text-muted-foreground">
                          {" "}
                          · {v.nickname}
                        </span>
                      )}
                    </span>
                    <span className="font-medium tabular-nums text-muted-foreground">
                      {isUnlimited(refuelLimit)
                        ? `${v.refuelCount} registro${v.refuelCount === 1 ? "" : "s"}`
                        : `${v.refuelCount} de ${refuelLimit}`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {BILLING_ENABLED && data.plan !== "free" && (
            <div className="mt-5 flex flex-col gap-2 border-t border-border pt-4 sm:flex-row">
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => router.push(`/assinatura?plano=${data.plan}`)}
              >
                Renovar agora
              </Button>
              {data.subscription?.status !== "canceled" && (
                <Button
                  variant="ghost"
                  className="flex-1 text-muted-foreground"
                  onClick={handleCancel}
                  disabled={canceling}
                >
                  {canceling ? "Cancelando..." : "Cancelar assinatura"}
                </Button>
              )}
            </div>
          )}
        </div>
      </div>

      {data.soldVehicles.length > 0 && (
        <div>
          <h2 className="text-base font-semibold">Vendidos</h2>
          <div className="mt-3 rounded-2xl border border-border bg-card divide-y divide-border">
            {data.soldVehicles.map((v) => (
              <Link
                key={v.id}
                href={`/vehicles/${v.id}`}
                className="flex items-center justify-between gap-3 p-4 text-sm"
              >
                <span className="truncate text-foreground">
                  {v.model}
                  {v.nickname && (
                    <span className="text-muted-foreground"> · {v.nickname}</span>
                  )}
                </span>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  Vendido em {new Date(v.soldAt).toLocaleDateString("pt-BR")}
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Pricing */}
      <div>
        <h2 className="text-base font-semibold">Fazer upgrade</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Desbloqueie mais veículos e mais registros de abastecimento.
        </p>
        <div className="mt-5">
          <PricingCards currentPlan={data.plan} />
          <EnterpriseBanner />
        </div>
      </div>
    </div>
  );
}
