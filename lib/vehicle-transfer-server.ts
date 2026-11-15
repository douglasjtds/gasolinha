import "server-only";
import { NextResponse } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import {
  normalizeTransferCode,
  type TransferOptions,
  type TransferStatus,
} from "@/lib/vehicle-transfer";

export type TransferRow = {
  id: string;
  vehicle_id: string | null;
  from_user_id: string | null;
  to_user_id: string | null;
  code: string;
  include_refuels: boolean;
  include_maintenances: boolean;
  include_costs: boolean;
  include_notes: boolean;
  include_attachments: boolean;
  status: TransferStatus;
  expires_at: string;
};

export function errorJson(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

/** Usuário da sessão, ou a resposta 401 pronta para devolver. */
export async function requireUser(): Promise<
  { user: User } | { response: NextResponse }
> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { response: errorJson("unauthorized", 401) };
  return { user };
}

/** O segmento da URL pode vir em formato de exibição ("abcd-efgh"). */
export async function readCode(
  params: Promise<{ code: string }>
): Promise<string | null> {
  const { code } = await params;
  // O Next já decodifica os params; decodificar de novo lança em "%" solto.
  return normalizeTransferCode(code);
}

export async function findTransferByCode(
  admin: SupabaseClient,
  code: string
): Promise<TransferRow | null> {
  const { data, error } = await admin
    .from("vehicle_transfers")
    .select(
      "id, vehicle_id, from_user_id, to_user_id, code, include_refuels, include_maintenances, include_costs, include_notes, include_attachments, status, expires_at"
    )
    .eq("code", code)
    .maybeSingle();
  if (error) throw error;
  return (data as TransferRow | null) ?? null;
}

export function optionsOf(t: TransferRow): TransferOptions {
  return {
    includeRefuels: t.include_refuels,
    includeMaintenances: t.include_maintenances,
    includeCosts: t.include_costs,
    includeNotes: t.include_notes,
    includeAttachments: t.include_attachments,
  };
}

