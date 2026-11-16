import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createAdminClient } from "@/lib/supabase/admin";
import { effectiveTransferStatus } from "@/lib/vehicle-transfer";
import {
  errorJson,
  findTransferByCode,
  optionsOf,
  readCode,
  requireUser,
} from "@/lib/vehicle-transfer-server";

type Dated = { date: string };

/**
 * Pré-visualização para o comprador. Nunca devolve ids nem dados do vendedor:
 * quem tem o código só precisa saber o que está recebendo.
 */
export async function GET(
  _request: Request,
  ctx: { params: Promise<{ code: string }> }
) {
  try {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    const { user } = auth;

    const code = await readCode(ctx.params);
    if (!code) return errorJson("invalid_code", 400);

    const admin = createAdminClient();
    const transfer = await findTransferByCode(admin, code);
    if (!transfer) return errorJson("transfer_not_found", 404);

    // Um RAISE no aceite desfaz tudo, então a vencida segue "pending" na
    // tabela; o status de verdade é derivado aqui.
    const status = effectiveTransferStatus(transfer);
    if (status === "expired") return errorJson("transfer_expired", 410);
    if (status !== "pending") return errorJson("transfer_not_pending", 410);
    if (transfer.from_user_id === user.id) return errorJson("transfer_self", 409);
    if (!transfer.vehicle_id) return errorJson("transfer_vehicle_unavailable", 410);

    const { data: vehicle, error: vehicleError } = await admin
      .from("vehicles")
      .select("model, brand, year, nickname, color, type, is_active, sold_at")
      .eq("id", transfer.vehicle_id)
      .maybeSingle();
    if (vehicleError) throw vehicleError;
    if (!vehicle || !vehicle.is_active || vehicle.sold_at) {
      return errorJson("transfer_vehicle_unavailable", 410);
    }

    let refuels: Dated[] = [];
    let maintenances: { id: string; date: string }[] = [];

    if (transfer.include_refuels) {
      const { data, error } = await admin
        .from("refuels")
        .select("date")
        .eq("vehicle_id", transfer.vehicle_id);
      if (error) throw error;
      refuels = (data ?? []) as Dated[];
    }
    if (transfer.include_maintenances) {
      const { data, error } = await admin
        .from("maintenances")
        .select("id, date")
        .eq("vehicle_id", transfer.vehicle_id);
      if (error) throw error;
      maintenances = (data ?? []) as { id: string; date: string }[];
    }

    let attachments = 0;
    if (
      transfer.include_maintenances &&
      transfer.include_attachments &&
      maintenances.length > 0
    ) {
      const { count, error } = await admin
        .from("maintenance_attachments")
        .select("id", { count: "exact", head: true })
        .in(
          "maintenance_id",
          maintenances.map((m) => m.id)
        );
      if (error) throw error;
      attachments = count ?? 0;
    }

    const dates = [...refuels, ...maintenances].map((r) => r.date).sort();

    return NextResponse.json({
      vehicle: {
        model: vehicle.model,
        brand: vehicle.brand,
        year: vehicle.year,
        nickname: vehicle.nickname,
        color: vehicle.color,
        type: vehicle.type,
      },
      counts: {
        refuels: refuels.length,
        maintenances: maintenances.length,
        attachments,
      },
      period: dates.length > 0 ? { from: dates[0], to: dates[dates.length - 1] } : null,
      options: optionsOf(transfer),
      expiresAt: transfer.expires_at,
    });
  } catch (error) {
    Sentry.captureException(error, { tags: { area: "transfer_preview" } });
    return errorJson("transfer_preview_failed", 500);
  }
}
