"use client";

import { useEffect, useRef, useState } from "react";
import { FileText, ImageIcon, Paperclip, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";
import { compressImage, ImageDecodeError } from "@/lib/image-compress";
import {
  MAX_ATTACHMENTS_PER_MAINTENANCE,
  formatFileSize,
  getSignedUrls,
  isImageAttachment,
  validateAttachment,
  type MaintenanceAttachment,
  type PendingAttachment,
} from "@/lib/maintenance-attachments";

export type AttachmentDraft =
  | { kind: "existing"; key: string; attachment: MaintenanceAttachment }
  | {
      kind: "new";
      key: string;
      pending: PendingAttachment;
      previewUrl: string | null;
    };

type Props = {
  drafts: AttachmentDraft[];
  onChange: (drafts: AttachmentDraft[]) => void;
  onProcessingChange?: (processing: boolean) => void;
};

/** Converte o arquivo escolhido em anexo pronto para subir, ou devolve o erro. */
async function prepareFile(file: File): Promise<PendingAttachment | string> {
  if (file.type.startsWith("image/")) {
    try {
      const pending = await compressImage(file);
      return validateAttachment({ type: pending.mimeType, size: pending.size }) ?? pending;
    } catch (err) {
      return err instanceof ImageDecodeError
        ? err.message
        : "Não foi possível processar esta imagem.";
    }
  }

  const error = validateAttachment(file);
  if (error) return error;
  return {
    blob: file,
    name: file.name,
    mimeType: file.type as PendingAttachment["mimeType"],
    size: file.size,
  };
}

export function MaintenanceAttachmentsField({
  drafts,
  onChange,
  onProcessingChange,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [processing, setProcessing] = useState(false);
  const [existingUrls, setExistingUrls] = useState<Record<string, string>>({});

  const remaining = MAX_ATTACHMENTS_PER_MAINTENANCE - drafts.length;

  // Thumbnails dos anexos já salvos (edição). Sem rede, fica o ícone.
  const existingImagePaths = drafts
    .filter(
      (d): d is Extract<AttachmentDraft, { kind: "existing" }> =>
        d.kind === "existing" && isImageAttachment(d.attachment.mime_type)
    )
    .map((d) => d.attachment.storage_path)
    .join("|");
  useEffect(() => {
    if (!existingImagePaths) return;
    let cancelled = false;
    getSignedUrls(createClient(), existingImagePaths.split("|"))
      .then((urls) => {
        if (!cancelled) setExistingUrls((prev) => ({ ...prev, ...urls }));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [existingImagePaths]);

  // Object URLs das prévias: liberados quando o draft sai da lista ou no unmount.
  const previewUrlsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const current = new Set(
      drafts.flatMap((d) => (d.kind === "new" && d.previewUrl ? [d.previewUrl] : []))
    );
    for (const url of previewUrlsRef.current) {
      if (!current.has(url)) URL.revokeObjectURL(url);
    }
    previewUrlsRef.current = current;
  }, [drafts]);
  useEffect(
    () => () => {
      for (const url of previewUrlsRef.current) URL.revokeObjectURL(url);
    },
    []
  );

  const setBusy = (busy: boolean) => {
    setProcessing(busy);
    onProcessingChange?.(busy);
  };

  const handleFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setError("");

    const accepted = files.slice(0, Math.max(remaining, 0));
    const errors: string[] = [];
    if (files.length > accepted.length) {
      errors.push(
        `Máximo de ${MAX_ATTACHMENTS_PER_MAINTENANCE} anexos por manutenção.`
      );
    }

    setBusy(true);
    const added: AttachmentDraft[] = [];
    for (const file of accepted) {
      const result = await prepareFile(file);
      if (typeof result === "string") {
        errors.push(`${file.name}: ${result}`);
        continue;
      }
      added.push({
        kind: "new",
        key: crypto.randomUUID(),
        pending: result,
        previewUrl: isImageAttachment(result.mimeType)
          ? URL.createObjectURL(result.blob)
          : null,
      });
    }
    setBusy(false);

    if (added.length > 0) onChange([...drafts, ...added]);
    if (errors.length > 0) setError(errors.join(" "));
  };

  const remove = (key: string) => {
    setError("");
    onChange(drafts.filter((d) => d.key !== key));
  };

  return (
    <div>
      <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">
        Nota de serviço{" "}
        <span className="text-muted-foreground/60">
          (opcional, até {MAX_ATTACHMENTS_PER_MAINTENANCE} arquivos)
        </span>
      </Label>

      {drafts.length > 0 && (
        <ul className="space-y-2 mb-2" aria-label="Anexos">
          {drafts.map((d) => {
            const name = d.kind === "new" ? d.pending.name : d.attachment.file_name;
            const size = d.kind === "new" ? d.pending.size : d.attachment.size_bytes;
            const mime = d.kind === "new" ? d.pending.mimeType : d.attachment.mime_type;
            const thumb =
              d.kind === "new"
                ? d.previewUrl
                : existingUrls[d.attachment.storage_path] ?? null;
            return (
              <li
                key={d.key}
                className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-zinc-50/50 p-2"
              >
                <div className="size-10 shrink-0 overflow-hidden rounded-lg bg-muted flex items-center justify-center">
                  {thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element -- blob/signed URL, fora do next/image
                    <img src={thumb} alt="" className="size-full object-cover" />
                  ) : isImageAttachment(mime) ? (
                    <ImageIcon className="size-4 text-muted-foreground" />
                  ) : (
                    <FileText className="size-4 text-muted-foreground" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm truncate">{name}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {formatFileSize(size)}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => remove(d.key)}
                  aria-label={`Remover ${name}`}
                >
                  <X className="size-4" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      {remaining > 0 && (
        <Button
          type="button"
          variant="outline"
          disabled={processing}
          onClick={() => inputRef.current?.click()}
          className="w-full rounded-xl py-3 h-auto text-sm border-dashed"
        >
          <Paperclip className="size-4 mr-1.5" />
          {processing ? "Preparando arquivo..." : "Anexar nota de serviço"}
        </Button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/*,application/pdf"
        multiple
        className="sr-only"
        // O botão visível é quem aciona; o input fica fora da árvore de
        // acessibilidade para não ser anunciado como um segundo botão.
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          handleFiles(Array.from(e.target.files ?? []));
          // Permite escolher o mesmo arquivo de novo depois de removê-lo.
          e.target.value = "";
        }}
      />

      <p className="text-xs text-muted-foreground mt-1.5">
        Foto ou PDF, até 10 MB. Fotos são reduzidas antes do envio.
      </p>
      {error && <p className="text-xs text-destructive mt-1.5">{error}</p>}
    </div>
  );
}
