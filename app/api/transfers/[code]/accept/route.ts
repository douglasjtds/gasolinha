import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  ATTACHMENTS_BUCKET,
  buildAttachmentPath,
  isAttachmentMimeType,
} from "@/lib/maintenance-attachments";
import {
  errorJson,
  readCode,
  requireUser,
} from "@/lib/vehicle-transfer-server";

type RpcAttachment = {
  source_path: string;
  new_maintenance_id: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
};

// Mensagem da exceção do RPC → resposta HTTP.
const RPC_ERRORS: Record<string, number> = {
  transfer_not_found: 404,
  transfer_expired: 410,
  transfer_not_pending: 410,
  transfer_vehicle_unavailable: 410,
  transfer_self: 409,
  vehicle_limit_reached: 403,
};

export async function POST(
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
    const { data, error } = await admin.rpc("accept_vehicle_transfer", {
      p_code: code,
      p_buyer_id: user.id,
    });

    if (error) {
      const status = RPC_ERRORS[error.message];
      if (status) return errorJson(error.message, status);
      throw error;
    }

    const result = data as { vehicle_id: string; attachments?: RpcAttachment[] };

    // O veículo e os registros já estão commitados; um anexo que falha só
    // vira aviso, o aceite não é desfeito.
    let attachmentWarnings = 0;
    for (const att of result.attachments ?? []) {
      try {
        if (!isAttachmentMimeType(att.mime_type)) throw new Error("mime inválido");
        const dest = buildAttachmentPath(
          user.id,
          att.new_maintenance_id,
          crypto.randomUUID(),
          att.mime_type
        );
        const { error: copyError } = await admin.storage
          .from(ATTACHMENTS_BUCKET)
          .copy(att.source_path, dest);
        if (copyError) throw copyError;

        const { error: insertError } = await admin
          .from("maintenance_attachments")
          .insert({
            maintenance_id: att.new_maintenance_id,
            user_id: user.id,
            storage_path: dest,
            file_name: att.file_name,
            mime_type: att.mime_type,
            size_bytes: att.size_bytes,
          });
        if (insertError) {
          await admin.storage.from(ATTACHMENTS_BUCKET).remove([dest]);
          throw insertError;
        }
      } catch (attachmentError) {
        attachmentWarnings += 1;
        Sentry.captureException(attachmentError, {
          tags: { area: "transfer_accept_attachment" },
        });
      }
    }

    return NextResponse.json({ vehicleId: result.vehicle_id, attachmentWarnings });
  } catch (error) {
    Sentry.captureException(error, { tags: { area: "transfer_accept" } });
    return errorJson("transfer_accept_failed", 500);
  }
}
