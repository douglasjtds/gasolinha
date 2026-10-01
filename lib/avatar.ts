import type { SupabaseClient, User } from "@supabase/supabase-js";

/**
 * Foto de perfil.
 *
 * O arquivo fica no bucket público `avatars`, em `{user_id}/{uuid}.jpg`, e
 * `profiles.avatar_path` aponta para ele. Sem foto enviada, vale a do Google
 * (o OAuth grava a URL em user_metadata). Ver supabase/schema.sql §10.
 */

export const AVATARS_BUCKET = "avatars";

// Espelha file_size_limit e allowed_mime_types do bucket em
// supabase/schema.sql §10. Mantenha os dois sincronizados.
export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
export const AVATAR_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

/** Lado do quadrado salvo. Sobra para o maior uso (card da conta) em tela 3x. */
export const AVATAR_DIMENSION = 512;

export function buildAvatarPath(userId: string, id: string): string {
  return `${userId}/${id}.jpg`;
}

/**
 * Foto que o Google mandou no login, se houver. O Supabase grava em
 * `avatar_url` e, em algumas versões, também em `picture`.
 */
export function oauthAvatarUrl(
  metadata: Record<string, unknown> | undefined
): string | null {
  for (const key of ["avatar_url", "picture"]) {
    const value = metadata?.[key];
    if (typeof value === "string" && value.startsWith("https://")) return value;
  }
  return null;
}

/** Até duas iniciais, para o avatar sem foto. Nome vazio → "". */
export function initials(name: string): string {
  // E-mail vira nome quando o cadastro não tem full_name (handle_new_user).
  const base = name.includes("@") ? name.split("@")[0] : name;
  const words = base
    .split(/[\s._-]+/)
    .filter((w) => /\p{L}/u.test(w));
  if (words.length === 0) return "";
  const first = words[0][0];
  const last = words.length > 1 ? words[words.length - 1][0] : "";
  return (first + last).toLocaleUpperCase("pt-BR");
}

/** URL para exibir: foto enviada, senão a do Google, senão null. */
export function getAvatarUrl(
  supabase: SupabaseClient,
  avatarPath: string | null,
  user: Pick<User, "user_metadata"> | null
): string | null {
  if (avatarPath) {
    return supabase.storage.from(AVATARS_BUCKET).getPublicUrl(avatarPath).data
      .publicUrl;
  }
  return oauthAvatarUrl(user?.user_metadata);
}

/**
 * Sobe a foto nova, aponta o perfil para ela e só então apaga a antiga.
 *
 * Nessa ordem, uma falha no meio nunca deixa o perfil apontando para um
 * arquivo que não existe: se o update falhar, quem sai é o arquivo novo.
 * Lança em qualquer falha; devolve o caminho novo.
 */
export async function uploadAvatar(
  supabase: SupabaseClient,
  userId: string,
  blob: Blob,
  previousPath: string | null
): Promise<string> {
  const path = buildAvatarPath(userId, crypto.randomUUID());
  const bucket = supabase.storage.from(AVATARS_BUCKET);

  const upload = await bucket.upload(path, blob, {
    contentType: "image/jpeg",
    upsert: false,
  });
  if (upload.error) throw upload.error;

  const update = await supabase
    .from("profiles")
    .update({ avatar_path: path })
    .eq("id", userId);
  if (update.error) {
    await bucket.remove([path]).catch(() => {});
    throw update.error;
  }

  if (previousPath) await removeAvatarFile(supabase, previousPath);
  return path;
}

/** Volta para "sem foto" (ou para a do Google). Lança se o perfil não salvar. */
export async function removeAvatar(
  supabase: SupabaseClient,
  userId: string,
  currentPath: string
): Promise<void> {
  const update = await supabase
    .from("profiles")
    .update({ avatar_path: null })
    .eq("id", userId);
  if (update.error) throw update.error;
  await removeAvatarFile(supabase, currentPath);
}

/** Órfão no Storage é aceitável; perfil apontando para o nada, não. */
async function removeAvatarFile(
  supabase: SupabaseClient,
  path: string
): Promise<void> {
  try {
    await supabase.storage.from(AVATARS_BUCKET).remove([path]);
  } catch {
    // Ver comentário acima.
  }
}

/**
 * Avisa o header que nome ou foto mudaram. Sem state manager no projeto, um
 * evento no window é o caminho mais curto entre /account e o layout.
 */
export const PROFILE_UPDATED_EVENT = "gasolinha:profile-updated";

export function notifyProfileUpdated(): void {
  window.dispatchEvent(new Event(PROFILE_UPDATED_EVENT));
}
