"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  MaintenanceForm,
  type AttachmentChanges,
} from "@/components/maintenance-form";
import {
  maintenanceToFormValues,
  normalizeMaintenance,
  upsertCachedMaintenance,
  type MaintenanceFormValues,
  type ParsedMaintenance,
} from "@/lib/maintenance";
import {
  deleteAttachments,
  uploadAttachments,
  type MaintenanceAttachment,
} from "@/lib/maintenance-attachments";
import { LoadErrorState } from "@/components/load-error";
import { updateCache } from "@/lib/offline-cache";
import {
  SUBMIT_OFFLINE_MESSAGE,
  isNetworkFailure,
  maybeOrThrow,
  getCurrentUser,
} from "@/lib/supabase-result";

type Vehicle = {
  id: string;
  model: string;
  nickname: string | null;
};

export default function EditMaintenancePage() {
  const params = useParams();
  const router = useRouter();
  const vehicleId = params.id as string;
  const maintenanceId = params.maintenanceId as string;

  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  const [initialValues, setInitialValues] =
    useState<MaintenanceFormValues | null>(null);
  const [initialAttachments, setInitialAttachments] = useState<
    MaintenanceAttachment[]
  >([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [pageLoading, setPageLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function fetchData() {
      setLoadError(false);
      setPageLoading(true);

      try {
        const supabase = createClient();
        const user = await getCurrentUser(supabase);
        if (!user) {
          router.push("/login");
          return;
        }

        const [vehicleRes, maintenanceRes] = await Promise.all([
          supabase
            .from("vehicles")
            .select("id, model, nickname")
            .eq("id", vehicleId)
            .eq("user_id", user.id)
            .single(),
          supabase
            .from("maintenances")
            .select("*, maintenance_attachments(*)")
            .eq("id", maintenanceId)
            .eq("user_id", user.id)
            .single(),
        ]);

        // Só PGRST116 é "não existe"; queda de rede vira LoadError.
        const vehicleData = maybeOrThrow(vehicleRes);
        const raw = maybeOrThrow(maintenanceRes);
        const normalized = raw ? normalizeMaintenance(raw) : null;

        if (!vehicleData || !normalized) {
          router.push(`/vehicles/${vehicleId}`);
          return;
        }
        if (cancelled) return;

        setVehicle(vehicleData);
        setInitialValues(maintenanceToFormValues(normalized));
        setInitialAttachments(normalized.attachments);
        setUserId(user.id);
        setPageLoading(false);
      } catch {
        if (cancelled) return;
        setLoadError(true);
        setPageLoading(false);
      }
    }

    fetchData();
    return () => {
      cancelled = true;
    };
  }, [vehicleId, maintenanceId, router, attempt]);

  const handleSubmit = async (
    values: ParsedMaintenance,
    { newFiles, removed }: AttachmentChanges
  ): Promise<{ error?: string; warning?: string }> => {
    const supabase = createClient();
    const updateRes = await supabase
      .from("maintenances")
      .update({
        types: values.types,
        date: values.date,
        odometer: values.odometer,
        total_cost: values.totalCost,
        shop: values.shop,
        notes: values.notes,
        reminders: values.reminders,
      })
      .eq("id", maintenanceId)
      .select("*")
      .single();

    if (updateRes.error) {
      return {
        error: isNetworkFailure(updateRes)
          ? SUBMIT_OFFLINE_MESSAGE
          : "Erro ao atualizar manutenção. Tente novamente.",
      };
    }

    // Mesmo motivo da tela de nova manutenção: a do veículo pode ficar com o
    // cache se a busca falhar, e um lembrete editado não pode voltar ao antigo.
    updateCache<{ maintenances?: { id: unknown }[] }>(
      `gasolinha:cache:vehicle:${vehicleId}`,
      (data) => ({
        ...data,
        maintenances: upsertCachedMaintenance(data.maintenances, updateRes.data),
      })
    );

    // Remove antes de subir: com 3 anexos, trocar um só cabe depois que o
    // antigo saiu (o trigger de limite conta as linhas).
    const removal = await deleteAttachments(supabase, removed);
    const { failed } =
      removal.ok && userId
        ? await uploadAttachments(supabase, userId, maintenanceId, newFiles)
        : { failed: newFiles.length };

    if (!removal.ok || failed > 0) {
      return {
        warning:
          "Manutenção salva, mas os anexos não foram todos atualizados. Confira em Editar.",
      };
    }

    return {};
  };

  if (loadError) {
    return <LoadErrorState onRetry={() => setAttempt((a) => a + 1)} />;
  }

  if (pageLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="size-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!vehicle || !initialValues) return null;

  return (
    <MaintenanceForm
      vehicle={vehicle}
      title="Editar manutenção"
      submitLabel="Salvar alterações"
      loadingLabel="Salvando..."
      successMessage="Manutenção atualizada!"
      initialValues={initialValues}
      initialAttachments={initialAttachments}
      onSubmit={handleSubmit}
    />
  );
}
