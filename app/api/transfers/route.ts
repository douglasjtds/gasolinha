import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  TRANSFER_TTL_DAYS,
  generateTransferCode,
  parseTransferOptions,
} from "@/lib/vehicle-transfer";
import { errorJson, requireUser } from "@/lib/vehicle-transfer-server";

const MAX_CODE_ATTEMPTS = 3;
const UNIQUE_VIOLATION = "23505";

/**
 * Cria o código de transferência de um veículo do usuário.
 * Tudo passa pelo service role: a tabela só concede SELECT ao vendedor.
 */
export async function POST(request: Request) {
  try {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    const { user } = auth;

    let body: { vehicleId?: unknown; options?: unknown };
    try {
      body = await request.json();
    } catch {
      return errorJson("invalid_json", 400);
    }

    if (typeof body.vehicleId !== "string" || body.vehicleId === "") {
      return errorJson("vehicle_not_found", 404);
    }
    const options = parseTransferOptions(body.options ?? {});
    if (!options) return errorJson("invalid_options", 400);

    const admin = createAdminClient();

    const { data: vehicle, error: vehicleError } = await admin
      .from("vehicles")
      .select("id")
      .eq("id", body.vehicleId)
      .eq("user_id", user.id)
      .eq("is_active", true)
      .is("sold_at", null)
      .maybeSingle();
    if (vehicleError) {
      // id que não é uuid cai aqui (22P02): para o cliente é veículo inexistente.
      if (vehicleError.code === "22P02") return errorJson("vehicle_not_found", 404);
      throw vehicleError;
    }
    if (!vehicle) return errorJson("vehicle_not_found", 404);

    // Uma pendente vencida ainda ocupa a vaga do índice único; libera antes.
    const { error: expireError } = await admin
      .from("vehicle_transfers")
      .update({ status: "expired" })
      .eq("vehicle_id", vehicle.id)
      .eq("status", "pending")
      .lte("expires_at", new Date().toISOString());
    if (expireError) throw expireError;

    const expiresAt = new Date(
      Date.now() + TRANSFER_TTL_DAYS * 24 * 60 * 60 * 1000
    ).toISOString();

    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
      const code = generateTransferCode();
      const { error } = await admin.from("vehicle_transfers").insert({
        vehicle_id: vehicle.id,
        from_user_id: user.id,
        code,
        include_refuels: options.includeRefuels,
        include_maintenances: options.includeMaintenances,
        include_costs: options.includeCosts,
        include_notes: options.includeNotes,
        include_attachments: options.includeAttachments,
        expires_at: expiresAt,
      });

      if (!error) {
        return NextResponse.json({ code, expiresAt }, { status: 201 });
      }
      if (error.code !== UNIQUE_VIOLATION) throw error;
      // Dois índices únicos: o do código (tenta outro) e o de uma pendente
      // por veículo (conflito de verdade).
      if (error.message.includes("idx_vehicle_transfers_one_pending")) {
        return errorJson("transfer_already_pending", 409);
      }
    }

    throw new Error("Não foi possível gerar um código de transferência único.");
  } catch (error) {
    Sentry.captureException(error, { tags: { area: "transfer_create" } });
    return errorJson("transfer_create_failed", 500);
  }
}
