import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Anexos de manutenção (nota de serviço, orçamento, foto da peça).
 *
 * Os arquivos ficam no bucket privado `maintenance-attachments`, em
 * `{user_id}/{maintenance_id}/{uuid}.{ext}` — as policies do Storage liberam
 * só a pasta do próprio usuário. A tabela `maintenance_attachments` guarda o
 * nome original e o tipo para a listagem não depender do Storage.
 */

export const ATTACHMENTS_BUCKET = "maintenance-attachments";

// Espelha o trigger check_attachment_limit e os CHECKs da tabela em
// supabase/schema.sql §9. Mantenha os dois sincronizados.
export const MAX_ATTACHMENTS_PER_MAINTENANCE = 3;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

export const ATTACHMENT_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

export type AttachmentMimeType = (typeof ATTACHMENT_MIME_TYPES)[number];

export type MaintenanceAttachment = {
  id: string;
  maintenance_id: string;
  storage_path: string;
  file_name: string;
  mime_type: AttachmentMimeType;
  size_bytes: number;
  created_at: string;
};

/** Arquivo pronto para subir: imagem já comprimida, tipo já validado. */
export type PendingAttachment = {
  blob: Blob;
  name: string;
  mimeType: AttachmentMimeType;
  size: number;
};

const EXTENSIONS: Record<AttachmentMimeType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

export function isAttachmentMimeType(value: unknown): value is AttachmentMimeType {
  return (
    typeof value === "string" &&
    (ATTACHMENT_MIME_TYPES as readonly string[]).includes(value)
  );
}

export function isImageAttachment(mime: AttachmentMimeType): boolean {
  return mime.startsWith("image/");
}

export function extensionForMime(mime: AttachmentMimeType): string {
  return EXTENSIONS[mime];
}

/** Erro em PT-BR para mostrar ao usuário, ou null se o arquivo serve. */
export function validateAttachment(file: {
  type: string;
  size: number;
}): string | null {
  if (!isAttachmentMimeType(file.type)) {
    return "Formato não suportado. Envie uma imagem ou PDF.";
  }
  if (file.size <= 0) return "Arquivo vazio.";
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return "Arquivo muito grande (máx. 10 MB).";
  }
  return null;
}

export function buildAttachmentPath(
  userId: string,
  maintenanceId: string,
  id: string,
  mime: AttachmentMimeType
): string {
  return `${userId}/${maintenanceId}/${id}.${extensionForMime(mime)}`;
}

/** Troca a extensão do nome (ou acrescenta, se não houver). */
export function replaceExtension(name: string, ext: string): string {
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  return `${base}.${ext}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString("pt-BR", {
    maximumFractionDigits: 1,
  })} MB`;
}

export function normalizeAttachment(raw: unknown): MaintenanceAttachment | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;

  if (
    typeof r.id !== "string" ||
    typeof r.maintenance_id !== "string" ||
    typeof r.storage_path !== "string" ||
    typeof r.file_name !== "string" ||
    typeof r.created_at !== "string" ||
    !isAttachmentMimeType(r.mime_type)
  ) {
    console.warn("normalizeAttachment: invalid attachment payload", r.id);
    return null;
  }

  const size = Number(r.size_bytes);
  return {
    id: r.id,
    maintenance_id: r.maintenance_id,
    storage_path: r.storage_path,
    file_name: r.file_name,
    mime_type: r.mime_type,
    size_bytes: Number.isFinite(size) ? size : 0,
    created_at: r.created_at,
  };
}

/**
 * Sobe os arquivos e registra cada um na tabela. Um por vez: o trigger de
 * limite conta as linhas, e a ordem de envio vira a ordem de exibição.
 *
 * Não lança. Devolve quantos falharam, para a tela avisar sem desfazer a
 * manutenção que já foi salva.
 */
export async function uploadAttachments(
  supabase: SupabaseClient,
  userId: string,
  maintenanceId: string,
  files: PendingAttachment[]
): Promise<{ failed: number }> {
  let failed = 0;

  for (const file of files) {
    const path = buildAttachmentPath(
      userId,
      maintenanceId,
      crypto.randomUUID(),
      file.mimeType
    );

    try {
      const upload = await supabase.storage
        .from(ATTACHMENTS_BUCKET)
        .upload(path, file.blob, { contentType: file.mimeType, upsert: false });
      if (upload.error) {
        failed++;
        continue;
      }

      const insert = await supabase.from("maintenance_attachments").insert({
        maintenance_id: maintenanceId,
        user_id: userId,
        storage_path: path,
        file_name: file.name,
        mime_type: file.mimeType,
        size_bytes: file.size,
      });
      if (insert.error) {
        // Sem a linha ninguém acha o arquivo: apaga para não ficar órfão.
        await supabase.storage.from(ATTACHMENTS_BUCKET).remove([path]);
        failed++;
      }
    } catch {
      failed++;
    }
  }

  return { failed };
}

/**
 * Apaga as linhas e depois os arquivos. Se só a remoção do Storage falhar,
 * sobra um arquivo órfão invisível — preferível a uma linha apontando para
 * um arquivo que não existe.
 */
export async function deleteAttachments(
  supabase: SupabaseClient,
  attachments: MaintenanceAttachment[]
): Promise<{ ok: boolean }> {
  if (attachments.length === 0) return { ok: true };

  const res = await supabase
    .from("maintenance_attachments")
    .delete()
    .in(
      "id",
      attachments.map((a) => a.id)
    );
  if (res.error) return { ok: false };

  await removeAttachmentFiles(supabase, attachments);
  return { ok: true };
}

/** Só o Storage, sem esperar resultado útil — as linhas já saíram por cascade. */
export async function removeAttachmentFiles(
  supabase: SupabaseClient,
  attachments: MaintenanceAttachment[]
): Promise<void> {
  if (attachments.length === 0) return;
  try {
    await supabase.storage
      .from(ATTACHMENTS_BUCKET)
      .remove(attachments.map((a) => a.storage_path));
  } catch {
    // Órfão aceitável; ver deleteAttachments.
  }
}

const SIGNED_URL_TTL_SECONDS = 60 * 60;

/** URL assinada por storage_path. Lança se o Storage não responder. */
export async function getSignedUrls(
  supabase: SupabaseClient,
  paths: string[]
): Promise<Record<string, string>> {
  if (paths.length === 0) return {};

  const { data, error } = await supabase.storage
    .from(ATTACHMENTS_BUCKET)
    .createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);
  if (error || !data) throw error ?? new Error("createSignedUrls sem dados");

  const urls: Record<string, string> = {};
  for (const item of data) {
    if (item.path && item.signedUrl) urls[item.path] = item.signedUrl;
  }
  return urls;
}
