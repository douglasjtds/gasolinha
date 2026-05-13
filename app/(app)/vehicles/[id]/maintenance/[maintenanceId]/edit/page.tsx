"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { MaintenanceForm } from "@/components/maintenance-form";
import {
  maintenanceToFormValues,
  normalizeMaintenance,
  type MaintenanceFormValues,
  type ParsedMaintenance,
} from "@/lib/maintenance";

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
  const [pageLoading, setPageLoading] = useState(true);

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

      const [vehicleRes, maintenanceRes] = await Promise.all([
        supabase
          .from("vehicles")
          .select("id, model, nickname")
          .eq("id", vehicleId)
          .eq("user_id", user.id)
          .single(),
        supabase
          .from("maintenances")
          .select("*")
          .eq("id", maintenanceId)
          .eq("user_id", user.id)
          .single(),
      ]);

      const normalized = maintenanceRes.data
        ? normalizeMaintenance(maintenanceRes.data)
        : null;

      if (!vehicleRes.data || !normalized) {
        router.push(`/vehicles/${vehicleId}`);
        return;
      }

      setVehicle(vehicleRes.data);
      setInitialValues(maintenanceToFormValues(normalized));
      setPageLoading(false);
    }
    fetchData();
  }, [vehicleId, maintenanceId, router]);

  const handleSubmit = async (
    values: ParsedMaintenance
  ): Promise<{ error?: string }> => {
    const supabase = createClient();
    const { error: updateError } = await supabase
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
      .eq("id", maintenanceId);

    if (updateError) {
      return { error: "Erro ao atualizar manutenção. Tente novamente." };
    }

    return {};
  };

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
      onSubmit={handleSubmit}
    />
  );
}
