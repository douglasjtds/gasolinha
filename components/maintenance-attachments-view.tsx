"use client";

import { useEffect, useState } from "react";
import { ExternalLink, FileText, ImageIcon } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { createClient } from "@/lib/supabase/client";
import {
  formatFileSize,
  getSignedUrls,
  isImageAttachment,
  type MaintenanceAttachment,
} from "@/lib/maintenance-attachments";

type Props = {
  attachments: MaintenanceAttachment[];
};

// `key` amarra o resultado aos caminhos pedidos: resultado de outro conjunto
// de anexos conta como "carregando".
type UrlResult =
  | { key: string; status: "error" }
  | { key: string; status: "ready"; urls: Record<string, string> };

/**
 * Anexos no dialog de detalhes. Imagem abre ampliada num dialog; PDF abre em
 * nova aba — é o que funciona no PWA do iOS, que não renderiza PDF embutido.
 */
export function MaintenanceAttachmentsView({ attachments }: Props) {
  const [result, setResult] = useState<UrlResult | null>(null);
  const [preview, setPreview] = useState<MaintenanceAttachment | null>(null);

  const pathsKey = attachments.map((a) => a.storage_path).join("|");
  useEffect(() => {
    if (!pathsKey) return;
    let cancelled = false;
    getSignedUrls(createClient(), pathsKey.split("|"))
      .then((urls) => {
        if (!cancelled) setResult({ key: pathsKey, status: "ready", urls });
      })
      .catch(() => {
        if (!cancelled) setResult({ key: pathsKey, status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [pathsKey]);

  if (attachments.length === 0) return null;

  const state = result?.key === pathsKey ? result : null;

  const urlFor = (a: MaintenanceAttachment) =>
    state?.status === "ready" ? state.urls[a.storage_path] ?? null : null;
  const previewUrl = preview ? urlFor(preview) : null;

  return (
    <div className="col-span-2">
      <p className="text-xs text-muted-foreground mb-1.5">Anexos</p>

      {state?.status === "error" ? (
        <p className="text-sm text-muted-foreground">
          Anexos indisponíveis sem conexão.
        </p>
      ) : (
        <ul className="grid grid-cols-3 gap-2" aria-label="Anexos da manutenção">
          {attachments.map((a) => {
            const url = urlFor(a);
            const isImage = isImageAttachment(a.mime_type);
            const tileClass =
              "flex aspect-square w-full flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border border-border bg-muted/40 text-muted-foreground transition-colors hover:border-zinc-300";

            if (!url) {
              return (
                <li key={a.id}>
                  <div className={`${tileClass} animate-pulse`} aria-busy="true">
                    <span className="sr-only">Carregando {a.file_name}</span>
                  </div>
                </li>
              );
            }

            return (
              <li key={a.id}>
                {isImage ? (
                  <button
                    type="button"
                    onClick={() => setPreview(a)}
                    className={tileClass}
                    aria-label={`Ampliar ${a.file_name}`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- signed URL, fora do next/image */}
                    <img src={url} alt="" className="size-full object-cover" />
                  </button>
                ) : (
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${tileClass} px-1.5`}
                    aria-label={`Abrir ${a.file_name}`}
                  >
                    <FileText className="size-6" />
                    <span className="w-full truncate text-center text-[11px] text-foreground">
                      {a.file_name}
                    </span>
                    <span className="flex items-center gap-0.5 text-[10px] tabular-nums">
                      {formatFileSize(a.size_bytes)}
                      <ExternalLink className="size-2.5" />
                    </span>
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <Dialog
        open={preview !== null}
        onOpenChange={(open) => {
          if (!open) setPreview(null);
        }}
      >
        <DialogContent className="max-w-[calc(100%-1rem)] sm:max-w-2xl p-2 gap-2">
          <DialogTitle className="truncate pr-10 pl-2 pt-1 text-sm">
            {preview?.file_name ?? "Anexo"}
          </DialogTitle>
          {previewUrl ? (
            <a href={previewUrl} target="_blank" rel="noopener noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element -- signed URL, fora do next/image */}
              <img
                src={previewUrl}
                alt={preview?.file_name ?? ""}
                className="max-h-[75dvh] w-full rounded-lg object-contain bg-muted"
              />
            </a>
          ) : (
            <div className="flex h-40 items-center justify-center">
              <ImageIcon className="size-6 text-muted-foreground" />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
