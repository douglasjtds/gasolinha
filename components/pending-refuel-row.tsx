"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Fuel, Clock, AlertTriangle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { createClient } from "@/lib/supabase/client";
import { formatBRL } from "@/lib/currency";
import { formatDateBR } from "@/lib/date";
import { fuelLabel, fuelUnit } from "@/lib/fuel-rules";
import { removePending, retryPending } from "@/lib/refuel-outbox";
import {
  SYNC_OK_TOAST_ID,
  SYNC_REJECTED_TOAST_ID,
  rejectedMessage,
  syncedMessage,
} from "@/lib/refuel-messages";
import { getCurrentUserOrOffline } from "@/lib/supabase-result";
import { syncOutbox } from "@/lib/refuel-sync-runner";
import type { PendingRefuel } from "@/lib/refuel-sync";

export type PendingRow = PendingRefuel & {
  km_driven: number | null;
  km_per_liter: number | null;
  price_per_liter: number;
  pendingStatus: "pending" | "rejected";
};

// Linha de um abastecimento que ainda está só neste aparelho. Não usa o
// SwipeableRow: editar/excluir agem no servidor e este item ainda não está lá.
export function PendingRefuelRow({ refuel }: { refuel: PendingRow }) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const rejected = refuel.pendingStatus === "rejected";

  async function discard() {
    setBusy(true);
    try {
      await removePending(refuel.id);
      setConfirmOpen(false);
      toast.success("Abastecimento descartado.");
    } catch {
      toast.error("Não foi possível descartar.");
    } finally {
      setBusy(false);
    }
  }

  async function retry() {
    setBusy(true);
    try {
      await retryPending(refuel.id);
      const supabase = createClient();
      // Identidade lida agora: a da tela pode ser de antes da rede voltar. Só
      // envia com usuário confirmado online (mesma regra do OutboxSync).
      const user = await getCurrentUserOrOffline(supabase);
      if (!user || user.offline) return;
      const { synced, rejected: failed } = await syncOutbox(supabase, user.id);
      if (synced > 0) toast.success(syncedMessage(synced), { id: SYNC_OK_TOAST_ID });
      if (failed > 0) toast.error(rejectedMessage(failed), { id: SYNC_REJECTED_TOAST_ID });
    } catch {
      toast.error("Não foi possível tentar de novo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card size="sm" data-testid="pending-refuel-row">
      <CardContent>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="rounded-lg bg-muted p-2 shrink-0">
              <Fuel className="size-4 text-muted-foreground" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="text-sm font-medium tabular-nums">
                  {Number(refuel.liters).toFixed(1)}
                  {fuelUnit(refuel.fuel_type)}
                </p>
                <span className="text-muted-foreground">·</span>
                <p className="text-sm text-muted-foreground tabular-nums">
                  {formatBRL(refuel.total_cost)}
                </p>
              </div>
              <p className="text-xs text-muted-foreground">
                {formatDateBR(refuel.date)} · {fuelLabel(refuel.fuel_type)}
                {refuel.km_driven !== null && (
                  <> · {Number(refuel.km_driven).toFixed(0)} km</>
                )}
              </p>
            </div>
          </div>
          <div className="text-right shrink-0">
            {refuel.km_per_liter !== null ? (
              <>
                <p className="text-sm font-semibold tabular-nums">
                  {Number(refuel.km_per_liter).toFixed(1)}
                </p>
                <p className="text-[10px] text-muted-foreground">
                  km/{fuelUnit(refuel.fuel_type)}
                </p>
              </>
            ) : (
              <p className="text-xs text-muted-foreground">
                {rejected ? "—" : "Base"}
              </p>
            )}
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5">
          {rejected ? (
            <Badge variant="destructive">
              <AlertTriangle data-icon="inline-start" />
              Não sincronizado
            </Badge>
          ) : (
            <Badge variant="outline">
              <Clock data-icon="inline-start" />
              Pendente
            </Badge>
          )}
          {refuel.error === "odometer_conflict" && (
            <span className="text-xs text-muted-foreground">
              Hodômetro menor que um registro já salvo
            </span>
          )}
          {refuel.error === "unknown" && (
            <span className="text-xs text-muted-foreground">
              Não foi possível enviar
            </span>
          )}
          <div className="ml-auto flex flex-wrap items-center justify-end gap-1">
            {refuel.error === "refuel_limit_reached" && (
              <Link
                href="/assinatura"
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                Fazer upgrade
              </Link>
            )}
            {(refuel.error === "unknown" ||
              refuel.error === "refuel_limit_reached") && (
              <Button size="sm" variant="outline" onClick={retry} disabled={busy}>
                Tentar de novo
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              className="text-destructive"
              onClick={() => setConfirmOpen(true)}
              disabled={busy}
            >
              Descartar
            </Button>
          </div>
        </div>
      </CardContent>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Descartar abastecimento?</DialogTitle>
            <DialogDescription>
              Tem certeza que deseja descartar o abastecimento de{" "}
              {formatDateBR(refuel.date)}? Ele ainda não foi enviado e os dados
              digitados serão perdidos. Esta ação não pode ser desfeita.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="destructive" onClick={discard} disabled={busy}>
              {busy ? "Descartando..." : "Descartar"}
            </Button>
            <Button
              variant="outline"
              onClick={() => setConfirmOpen(false)}
              disabled={busy}
            >
              Cancelar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
