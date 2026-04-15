"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Badge } from "@/components/ui/badge";
import { PricingCards } from "@/components/pricing-cards";
import { EnterpriseBanner } from "@/components/enterprise-banner";
import { PLANS, isUnlimited, isPlan, type Plan } from "@/lib/plans";
import { Crown, User } from "lucide-react";

type VehicleUsage = {
  id: string;
  model: string;
  nickname: string | null;
  refuelCount: number;
};

type AccountData = {
  name: string;
  email: string;
  plan: Plan;
  vehicles: VehicleUsage[];
};

export default function AccountPage() {
  const router = useRouter();
  const [data, setData] = useState<AccountData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchData() {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.push("/login");
        return;
      }

      const [profileRes, vehiclesRes] = await Promise.all([
        supabase
          .from("profiles")
          .select("name, plan")
          .eq("id", user.id)
          .single(),
        supabase
          .from("vehicles")
          .select("id, model, nickname, refuels(count)")
          .eq("user_id", user.id)
          .eq("is_active", true)
          .order("created_at", { ascending: true }),
      ]);

      const plan: Plan = isPlan(profileRes.data?.plan)
        ? profileRes.data!.plan
        : "free";

      const vehicles: VehicleUsage[] = (vehiclesRes.data ?? []).map(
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
        name: profileRes.data?.name || user.email || "",
        email: user.email || "",
        plan,
        vehicles,
      });
      setLoading(false);
    }
    fetchData();
  }, [router]);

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
        <div className="mt-4 rounded-2xl border border-border bg-card p-5">
          <div className="flex items-center gap-3">
            <div className="rounded-full bg-muted p-3">
              <User className="size-5 text-muted-foreground" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground truncate">
                {data.name}
              </p>
              <p className="text-xs text-muted-foreground truncate">
                {data.email}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Current plan usage */}
      <div>
        <h2 className="text-base font-semibold">Seu plano</h2>
        <div className="mt-3 rounded-2xl border border-border bg-card p-5">
          <div className="flex items-center gap-2 mb-4">
            <Crown className="size-5 text-primary" />
            <span className="text-sm font-medium">Plano atual</span>
            <Badge className="text-[10px] uppercase">{config.name}</Badge>
          </div>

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
        </div>
      </div>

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
