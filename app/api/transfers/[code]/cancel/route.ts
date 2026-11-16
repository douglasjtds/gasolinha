import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  errorJson,
  readCode,
  requireUser,
} from "@/lib/vehicle-transfer-server";

/**
 * Cancela uma transferência pendente do próprio vendedor. Qualquer outro caso
 * (não é dele, já aceita/cancelada/expirada) é 404, para não revelar se o
 * código existe. Uma pendente já vencida também é 404: está morta de qualquer
 * forma e a criação a marca como expirada.
 */
export async function POST(
  _request: Request,
  ctx: { params: Promise<{ code: string }> }
) {
  try {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;

    const code = await readCode(ctx.params);
    if (!code) return errorJson("invalid_code", 400);

    const admin = createAdminClient();
    const { data, error } = await admin
      .from("vehicle_transfers")
      .update({ status: "cancelled" })
      .eq("code", code)
      .eq("from_user_id", auth.user.id)
      .eq("status", "pending")
      .gt("expires_at", new Date().toISOString())
      .select("id");
    if (error) throw error;
    if (!data || data.length === 0) return errorJson("transfer_not_found", 404);

    return NextResponse.json({});
  } catch (error) {
    Sentry.captureException(error, { tags: { area: "transfer_cancel" } });
    return errorJson("transfer_cancel_failed", 500);
  }
}
