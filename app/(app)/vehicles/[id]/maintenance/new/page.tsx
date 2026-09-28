"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { UpsellScreen } from "@/components/upsell-screen";
import { MaintenanceForm } from "@/components/maintenance-form";
import { PLANS, isUnlimited, nextPlan, getEffectivePlan, type Plan } from "@/lib/plans";
import type { ParsedMaintenance } from "@/lib/maintenance";

type Vehicle = {
  id: string;
  model: string;
  nickname: string | null;
};

export default function NewMaintenancePage() {
  const params = useParams();
  const router = useRouter();
  const vehicleId = params.id as string;

  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  const [maintenanceCount, setMaintenanceCount] = useState(0);
  const [checkingLimit, setCheckingLimit] = useState(true);
  const [limitReached, setLimitReached] = useState(false);
  const [plan, setPlan] = useState<Plan>("free");
  const [lastOdometer, setLastOdometer] = useState<number | null>(null);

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

      const [vehicleRes, countRes, profileRes, lastRefuelRes, lastMaintRes] =
        await Promise.all([
          supabase
            .from("vehicles")
            .select("id, model, nickname")
            .eq("id", vehicleId)
            .eq("user_id", user.id)
            .single(),
          supabase
            .from("maintenances")
            .select("*", { count: "exact", head: true })
            .eq("vehicle_id", vehicleId),
          supabase
            .from("profiles")
            .select("plan, plan_expires_at")
            .eq("id", user.id)
            .single(),
          supabase
            .from("refuels")
            .select("odometer")
            .eq("vehicle_id", vehicleId)
            .order("odometer", { ascending: false })
            .limit(1),
          supabase
            .from("maintenances")
            .select("odometer")
            .eq("vehicle_id", vehicleId)
            .order("odometer", { ascending: false })
            .limit(1),
        ]);

      if (!vehicleRes.data) {
        router.push("/dashboard");
        return;
      }

      setVehicle(vehicleRes.data);

      const count = countRes.count ?? 0;
      const userPlan: Plan = getEffectivePlan(
        profileRes.data?.plan,
        profileRes.data?.plan_expires_at
      );
      setMaintenanceCount(count);
      setPlan(userPlan);

      const limit = PLANS[userPlan].maintenanceLimitPerVehicle;
      if (!isUnlimited(limit) && count >= limit) {
        setLimitReached(true);
      }

      const lastRefuelOdo = lastRefuelRes.data?.[0]?.odometer ?? null;
      const lastMaintOdo = lastMaintRes.data?.[0]?.odometer ?? null;
      const last = Math.max(
        Number(lastRefuelOdo ?? 0),
        Number(lastMaintOdo ?? 0)
      );
      setLastOdometer(last > 0 ? last : null);

      setCheckingLimit(false);
    }
    fetchData();
  }, [vehicleId, router]);

  const handleSubmit = async (
    values: ParsedMaintenance
  ): Promise<{ error?: string }> => {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      router.push("/login");
      return { error: "Sessão expirada." };
    }

    const { count } = await supabase
      .from("maintenances")
      .select("*", { count: "exact", head: true })
      .eq("vehicle_id", vehicleId);

    const limit = PLANS[plan].maintenanceLimitPerVehicle;
    if (!isUnlimited(limit) && count !== null && count >= limit) {
      return {
        error: `Limite de manutenções atingido no plano ${PLANS[plan].name}.`,
      };
    }

    const { error: insertError } = await supabase.from("maintenances").insert({
      vehicle_id: vehicleId,
      user_id: user.id,
      types: values.types,
      date: values.date,
      odometer: values.odometer,
      total_cost: values.totalCost,
      shop: values.shop,
      notes: values.notes,
      reminders: values.reminders,
    });

    if (insertError) {
      if (insertError.message?.includes("maintenance_limit_reached")) {
        return {
          error: `Limite de manutenções atingido no plano ${PLANS[plan].name}. Faça upgrade para continuar.`,
        };
      }
      return { error: "Erro ao registrar manutenção. Tente novamente." };
    }

    return {};
  };

  if (checkingLimit) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="size-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  if (limitReached) {
    return (
      <UpsellScreen
        type="maintenance"
        backHref={`/vehicles/${vehicleId}`}
        usageCount={maintenanceCount}
        usageLimit={PLANS[plan].maintenanceLimitPerVehicle}
        currentPlan={plan}
        targetPlan={nextPlan(plan)}
      />
    );
  }

  if (!vehicle) return null;

  return (
    <MaintenanceForm
      vehicle={vehicle}
      title="Nova manutenção"
      submitLabel="Registrar manutenção"
      loadingLabel="Registrando..."
      successMessage="Manutenção registrada!"
      lastOdometer={lastOdometer}
      onSubmit={handleSubmit}
    />
  );
}
