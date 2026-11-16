"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Copy, MessageCircle, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  DEFAULT_TRANSFER_OPTIONS,
  effectiveTransferStatus,
  formatTransferCode,
  type TransferOptions,
  type TransferStatus,
} from "@/lib/vehicle-transfer";

type VehicleTransferDialogProps = {
  vehicleId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

type PendingTransfer = { code: string; expiresAt: string };

type LoadState = "loading" | "error" | "ready";

const OPTION_FIELDS: { key: keyof TransferOptions; label: string }[] = [
  { key: "includeRefuels", label: "Abastecimentos" },
  { key: "includeMaintenances", label: "Manutenções" },
  { key: "includeCosts", label: "Valores" },
  { key: "includeNotes", label: "Observações" },
  { key: "includeAttachments", label: "Notas fiscais" },
];

// dd/mm no fuso de Brasília: expires_at é timestamptz, e perto da meia-noite
// o fuso do aparelho poderia mostrar o dia errado.
function formatValidUntil(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
}

function transferLink(code: string): string {
  return `${window.location.origin}/transferir/${code}`;
}

export function VehicleTransferDialog({
  vehicleId,
  open,
  onOpenChange,
}: VehicleTransferDialogProps) {
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [pending, setPending] = useState<PendingTransfer | null>(null);
  const [options, setOptions] = useState<TransferOptions>(DEFAULT_TRANSFER_OPTIONS);
  const [submitting, setSubmitting] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const loadPending = useCallback(async (): Promise<PendingTransfer | null> => {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("vehicle_transfers")
      .select("code, status, expires_at")
      .eq("vehicle_id", vehicleId)
      .eq("status", "pending")
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(1);
    if (error) throw error;
    const row = (data ?? [])[0] as
      | { code: string; status: TransferStatus; expires_at: string }
      | undefined;
    if (!row || effectiveTransferStatus(row) !== "pending") return null;
    return { code: row.code, expiresAt: row.expires_at };
  }, [vehicleId]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    loadPending()
      .then((found) => {
        if (cancelled) return;
        setPending(found);
        setLoadState("ready");
      })
      .catch(() => {
        if (!cancelled) setLoadState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [open, loadPending, attempt]);

  // O efeito acima só grava o resultado; o "carregando" vem daqui, ao fechar
  // (para a próxima abertura) e ao pedir nova tentativa.
  const reload = () => {
    setLoadState("loading");
    setAttempt((a) => a + 1);
  };

  const setOption = (key: keyof TransferOptions, checked: boolean) => {
    setOptions((prev) => {
      const next = { ...prev, [key]: checked };
      // Nota fiscal pertence a uma manutenção: sem manutenções, não vai junto.
      if (key === "includeMaintenances" && !checked) next.includeAttachments = false;
      return next;
    });
  };

  const canGenerate = options.includeRefuels || options.includeMaintenances;

  const handleGenerate = async () => {
    if (!canGenerate) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vehicleId, options }),
      });
      if (res.status === 201) {
        const data = (await res.json()) as { code: string; expiresAt: string };
        setPending({ code: data.code, expiresAt: data.expiresAt });
        return;
      }
      if (res.status === 409) {
        // Outra aba ou aparelho já gerou: mostra o código que existe.
        const found = await loadPending();
        if (found) {
          setPending(found);
          return;
        }
      }
      if (res.status === 404) {
        toast.error("Este veículo não pode mais ser transferido.");
        return;
      }
      toast.error("Erro ao gerar o código. Tente novamente.");
    } catch {
      toast.error("Sem conexão. Tente gerar o código de novo.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async () => {
    if (!pending) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/transfers/${pending.code}/cancel`, {
        method: "POST",
      });
      if (res.ok) {
        setPending(null);
        setOptions(DEFAULT_TRANSFER_OPTIONS);
        toast.success("Transferência cancelada.");
        return;
      }
      if (res.status === 404) {
        // Já aceita, expirada ou cancelada em outro lugar: recarrega o estado.
        toast.error("Esta transferência não está mais pendente.");
        reload();
        return;
      }
      toast.error("Erro ao cancelar. Tente novamente.");
    } catch {
      toast.error("Sem conexão. Tente cancelar de novo.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async () => {
    if (!pending) return;
    try {
      await navigator.clipboard.writeText(transferLink(pending.code));
      toast.success("Link copiado!");
    } catch {
      toast.error("Não foi possível copiar. Copie o código manualmente.");
    }
  };

  const whatsappHref = pending
    ? `https://wa.me/?text=${encodeURIComponent(
        `Aceite a transferência do veículo no Gasolinha: ${transferLink(pending.code)}`
      )}`
    : "";

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && submitting) return;
        if (!next) {
          setLoadState("loading");
          setPending(null);
          setOptions(DEFAULT_TRANSFER_OPTIONS);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Transferir propriedade do veículo</DialogTitle>
          <DialogDescription>
            {pending
              ? "Envie o link ao comprador. Quando ele aceitar, o veículo fica como vendido e somente leitura na sua conta."
              : "Escolha o que vai junto com o veículo. O comprador precisa ter conta no Gasolinha."}
          </DialogDescription>
        </DialogHeader>

        {loadState === "loading" && (
          <div className="flex justify-center py-6">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        )}

        {loadState === "error" && (
          <div className="space-y-3 py-2 text-center">
            <p className="text-sm text-muted-foreground">
              Não foi possível carregar a transferência.
            </p>
            <Button variant="outline" size="sm" onClick={reload}>
              Tentar novamente
            </Button>
          </div>
        )}

        {loadState === "ready" && pending && (
          <>
            <div className="rounded-xl border border-border bg-muted/30 p-4 text-center">
              <p className="text-xs text-muted-foreground">Código</p>
              <p
                className="mt-1 font-mono text-2xl font-semibold tracking-widest tabular-nums"
                data-testid="transfer-code"
              >
                {formatTransferCode(pending.code)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                Válido até {formatValidUntil(pending.expiresAt)}
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <Button variant="outline" onClick={handleCopy} disabled={submitting}>
                <Copy className="size-4 mr-2" />
                Copiar link
              </Button>
              <Button
                variant="secondary"
                render={
                  <a href={whatsappHref} target="_blank" rel="noopener noreferrer" />
                }
              >
                <MessageCircle className="size-4 mr-2" />
                Enviar pelo WhatsApp
              </Button>
            </div>
            <DialogFooter>
              <Button
                variant="ghost"
                className="text-destructive hover:text-destructive hover:bg-destructive/10"
                onClick={handleCancel}
                disabled={submitting}
              >
                {submitting ? "Cancelando..." : "Cancelar transferência"}
              </Button>
            </DialogFooter>
          </>
        )}

        {loadState === "ready" && !pending && (
          <>
            <div className="space-y-3">
              {OPTION_FIELDS.map(({ key, label }) => {
                const disabled =
                  key === "includeAttachments" && !options.includeMaintenances;
                const id = `transfer-${key}`;
                return (
                  <div key={key}>
                    <label
                      htmlFor={id}
                      className={`flex items-center gap-3 text-sm ${
                        disabled ? "opacity-50" : "cursor-pointer"
                      }`}
                    >
                      <Checkbox
                        id={id}
                        checked={options[key]}
                        disabled={disabled}
                        onCheckedChange={(checked) => setOption(key, checked === true)}
                      />
                      {label}
                    </label>
                    {key === "includeAttachments" && (
                      <p className="mt-1 pl-7 text-xs text-muted-foreground">
                        Notas fiscais podem conter seu nome e CPF
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
            {!canGenerate && (
              <p className="text-xs text-destructive">
                Marque abastecimentos ou manutenções.
              </p>
            )}
            <DialogFooter>
              <Button onClick={handleGenerate} disabled={!canGenerate || submitting}>
                {submitting ? "Gerando..." : "Gerar código"}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
