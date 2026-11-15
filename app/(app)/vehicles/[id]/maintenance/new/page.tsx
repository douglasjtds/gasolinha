"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { UpsellScreen } from "@/components/upsell-screen";
import {
  EMPTY_VALUES,
  MaintenanceForm,
  type AttachmentChanges,
} from "@/components/maintenance-form";
import { PLANS, isUnlimited, nextPlan, getEffectivePlan, type Plan } from "@/lib/plans";
import {
  isMaintenanceType,
  isReminderable,
  upsertCachedMaintenance,
  type MaintenanceFormValues,
  type ParsedMaintenance,
} from "@/lib/maintenance";
import { getBrasiliaToday } from "@/lib/date";
import { uploadAttachments } from "@/lib/maintenance-attachments";
import { updateCache } from "@/lib/offline-cache";
import { LoadErrorState } from "@/components/load-error";
import {
  SUBMIT_OFFLINE_MESSAGE,
  countOrThrow,
  dataOrThrow,
  isNetworkFailure,
  maybeOrThrow,
  getCurrentUser,
} from "@/lib/supabase-result";

type Vehicle = {
  id: string;
  model: string;
  nickname: string | null;
};

export default function NewMaintenancePage() {
  const params = useParams();
  const router = useRouter();
  const vehicleId = params.id as string;
  // Vem do "Registrar manutenção" do alerta: já abre com o tipo vencido.
  const typeParam = useSearchParams().get("type");
  const prefillType =
    isMaintenanceType(typeParam) && isReminderable(typeParam) ? typeParam : null;

  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  const [maintenanceCount, setMaintenanceCount] = useState(0);
  const [checkingLimit, setCheckingLimit] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [limitReached, setLimitReached] = useState(false);
  const [plan, setPlan] = useState<Plan>("free");
  const [lastOdometer, setLastOdometer] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function fetchData() {
      setLoadError(false);
      setCheckingLimit(true);

      try {
        const supabase = createClient();
        const user = await getCurrentUser(supabase);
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
              .eq("vehicle_id", vehicleId)
              .is("inherited_from_transfer_id", null),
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

        // Só PGRST116 é "não existe"; queda de rede vira LoadError.
        const vehicleData = maybeOrThrow(vehicleRes);
        if (!vehicleData) {
          router.push("/dashboard");
          return;
        }

        // O perfil é o crítico: o limite free de manutenção é 0, então um perfil
        // que falha e vira "free" mostra tela de upgrade para quem já assina.
        const count = countOrThrow(countRes);
        const profile = dataOrThrow(profileRes);
        const lastRefuelOdo = dataOrThrow(lastRefuelRes)[0]?.odometer ?? null;
        const lastMaintOdo = dataOrThrow(lastMaintRes)[0]?.odometer ?? null;
        if (cancelled) return;

        setVehicle(vehicleData);

        const userPlan: Plan = getEffectivePlan(profile.plan, profile.plan_expires_at);
        setMaintenanceCount(count);
        setPlan(userPlan);

        const limit = PLANS[userPlan].maintenanceLimitPerVehicle;
        setLimitReached(!isUnlimited(limit) && count >= limit);

        const last = Math.max(
          Number(lastRefuelOdo ?? 0),
          Number(lastMaintOdo ?? 0)
        );
        setLastOdometer(last > 0 ? last : null);

        setCheckingLimit(false);
      } catch {
        if (cancelled) return;
        setLoadError(true);
        setCheckingLimit(false);
      }
    }

    fetchData();
    return () => {
      cancelled = true;
    };
  }, [vehicleId, router, attempt]);

  const handleSubmit = async (
    values: ParsedMaintenance,
    { newFiles }: AttachmentChanges
  ): Promise<{ error?: string; warning?: string }> => {
    const supabase = createClient();
    let user;
    let count: number;
    try {
      user = await getCurrentUser(supabase);
      if (!user) {
        router.push("/login");
        return { error: "Sessão expirada." };
      }

      count = countOrThrow(
        await supabase
          .from("maintenances")
          .select("*", { count: "exact", head: true })
          .eq("vehicle_id", vehicleId)
          .is("inherited_from_transfer_id", null)
      );
    } catch {
      // Queda de rede no envio: fica na tela, com tudo o que foi digitado.
      return { error: SUBMIT_OFFLINE_MESSAGE };
    }

    const limit = PLANS[plan].maintenanceLimitPerVehicle;
    if (!isUnlimited(limit) && count >= limit) {
      return {
        error: `Limite de manutenções atingido no plano ${PLANS[plan].name}.`,
      };
    }

    const insertRes = await supabase.from("maintenances").insert({
      vehicle_id: vehicleId,
      user_id: user.id,
      types: values.types,
      date: values.date,
      odometer: values.odometer,
      total_cost: values.totalCost,
      shop: values.shop,
      notes: values.notes,
      reminders: values.reminders,
    })
      .select("*")
      .single();

    const insertError = insertRes.error;
    if (insertError) {
      if (isNetworkFailure(insertRes)) {
        return { error: SUBMIT_OFFLINE_MESSAGE };
      }
      if (insertError.message?.includes("maintenance_limit_reached")) {
        return {
          error: `Limite de manutenções atingido no plano ${PLANS[plan].name}. Faça upgrade para continuar.`,
        };
      }
      return { error: "Erro ao registrar manutenção. Tente novamente." };
    }

    // A tela do veículo mostra o cache antes de buscar e fica com ele se a
    // busca falhar. Sem a manutenção nova ali, o alerta que ela supera volta.
    updateCache<{ maintenances?: { id: unknown }[] }>(
      `gasolinha:cache:vehicle:${vehicleId}`,
      (data) => ({
        ...data,
        maintenances: upsertCachedMaintenance(data.maintenances, insertRes.data),
      })
    );

    // A manutenção já está salva: falha de anexo vira aviso, não erro — senão
    // um novo envio duplicaria o registro.
    const { failed } = await uploadAttachments(
      supabase,
      user.id,
      insertRes.data.id,
      newFiles
    );
    if (failed > 0) {
      return {
        warning: `Manutenção salva, mas ${failed} anexo(s) não foram enviados. Tente de novo em Editar.`,
      };
    }

    return {};
  };

  if (loadError) {
    return <LoadErrorState onRetry={() => setAttempt((a) => a + 1)} />;
  }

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

  // Só o tipo vem do alerta. O odômetro fica vazio: o último registro quase
  // nunca é o km do serviço, e o form já mostra ele como referência.
  const initialValues: MaintenanceFormValues | undefined = prefillType
    ? { ...EMPTY_VALUES, date: getBrasiliaToday(), types: [prefillType] }
    : undefined;

  return (
    <MaintenanceForm
      vehicle={vehicle}
      title="Nova manutenção"
      submitLabel="Registrar manutenção"
      loadingLabel="Registrando..."
      successMessage="Manutenção registrada!"
      initialValues={initialValues}
      lastOdometer={lastOdometer}
      onSubmit={handleSubmit}
    />
  );
}
