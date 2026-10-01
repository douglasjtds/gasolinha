"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { Camera, Pencil } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { UserAvatar } from "@/components/user-avatar";
import { compressImage, ImageDecodeError } from "@/lib/image-compress";
import {
  AVATAR_DIMENSION,
  MAX_AVATAR_BYTES,
  getAvatarUrl,
  notifyProfileUpdated,
  removeAvatar,
  uploadAvatar,
} from "@/lib/avatar";

const MAX_NAME_LENGTH = 80;

export type ProfileInfo = {
  userId: string;
  name: string;
  email: string;
  avatarPath: string | null;
  /** user_metadata do auth, de onde sai a foto do Google. */
  metadata: Record<string, unknown>;
};

export function ProfileCard({
  profile,
  onChange,
}: {
  profile: ProfileInfo;
  onChange: (patch: Partial<Pick<ProfileInfo, "name" | "avatarPath">>) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(profile.name);
  const [savingName, setSavingName] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);

  const supabase = createClient();
  const avatarUrl = getAvatarUrl(supabase, profile.avatarPath, {
    user_metadata: profile.metadata,
  });

  const startEditing = () => {
    setDraftName(profile.name);
    setEditing(true);
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = draftName.trim();
    if (!name) {
      toast.error("Informe seu nome.");
      return;
    }
    if (name === profile.name) {
      setEditing(false);
      return;
    }

    setSavingName(true);
    try {
      const { error } = await supabase
        .from("profiles")
        .update({ name })
        .eq("id", profile.userId);
      if (error) throw error;
      onChange({ name });
      notifyProfileUpdated();
      setEditing(false);
      toast.success("Nome atualizado.");
    } catch {
      toast.error("Não foi possível salvar. Tente novamente.");
    } finally {
      setSavingName(false);
    }
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Limpa já: escolher a mesma foto de novo precisa disparar onChange.
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Escolha uma imagem.");
      return;
    }

    setPhotoBusy(true);
    try {
      const compressed = await compressImage(file, {
        maxDimension: AVATAR_DIMENSION,
        square: true,
      });
      if (compressed.size > MAX_AVATAR_BYTES) {
        toast.error("Imagem muito grande. Tente outra foto.");
        return;
      }
      const path = await uploadAvatar(
        supabase,
        profile.userId,
        compressed.blob,
        profile.avatarPath
      );
      onChange({ avatarPath: path });
      notifyProfileUpdated();
      toast.success("Foto atualizada.");
    } catch (error) {
      toast.error(
        error instanceof ImageDecodeError
          ? error.message
          : "Não foi possível enviar a foto. Tente novamente."
      );
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleRemovePhoto = async () => {
    if (!profile.avatarPath) return;
    setPhotoBusy(true);
    try {
      await removeAvatar(supabase, profile.userId, profile.avatarPath);
      onChange({ avatarPath: null });
      notifyProfileUpdated();
      toast.success("Foto removida.");
    } catch {
      toast.error("Não foi possível remover a foto. Tente novamente.");
    } finally {
      setPhotoBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-border bg-card p-5">
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={photoBusy}
          className="group relative rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60"
          aria-label={avatarUrl ? "Trocar foto de perfil" : "Adicionar foto de perfil"}
        >
          <UserAvatar
            src={avatarUrl}
            name={profile.name}
            className="size-16 text-lg"
          />
          <span className="absolute -bottom-0.5 -right-0.5 flex size-6 items-center justify-center rounded-full border-2 border-card bg-primary text-primary-foreground">
            {photoBusy ? (
              <span className="size-3 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent" />
            ) : (
              <Camera className="size-3" />
            )}
          </span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleFile}
          data-testid="avatar-input"
        />

        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-foreground truncate">
            {profile.name}
          </p>
          <p className="text-xs text-muted-foreground truncate">
            {profile.email}
          </p>
          {profile.avatarPath && !editing && (
            <button
              type="button"
              onClick={handleRemovePhoto}
              disabled={photoBusy}
              className="mt-1 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline disabled:opacity-50"
            >
              Remover foto
            </button>
          )}
        </div>

        {!editing && (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={startEditing}
            aria-label="Editar nome"
            className="text-muted-foreground"
          >
            <Pencil />
          </Button>
        )}
      </div>

      {editing && (
        <form
          onSubmit={handleSaveName}
          className="mt-4 space-y-3 border-t border-border pt-4"
        >
          <div>
            <Label
              htmlFor="profile-name"
              className="text-xs font-medium text-muted-foreground mb-1.5"
            >
              Nome
            </Label>
            <Input
              id="profile-name"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              maxLength={MAX_NAME_LENGTH}
              autoComplete="name"
              autoFocus
              className="bg-zinc-50/50 border-zinc-200 text-sm rounded-xl px-4 py-3 h-auto focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary placeholder:text-zinc-300"
            />
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={() => setEditing(false)}
              disabled={savingName}
            >
              Cancelar
            </Button>
            <Button type="submit" className="flex-1" disabled={savingName}>
              {savingName ? "Salvando..." : "Salvar"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
