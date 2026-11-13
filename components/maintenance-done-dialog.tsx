"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { getBrasiliaToday } from "@/lib/date";
import {
  MAINTENANCE_TYPE_LABELS,
  parseDecimal,
  replaceReminder,
  sanitizeDecimal,
  type Maintenance,
  type MaintenanceAlert,
  type MaintenanceReminder,
} from "@/lib/maintenance";
import {
  SUBMIT_OFFLINE_MESSAGE,
  isNetworkFailure,
} from "@/lib/supabase-result";

type MaintenanceDoneDialogProps = {
  alert: MaintenanceAlert | null;
  vehicleId: string;
  currentOdometer: number | null;
  onClose: () => void;
  onMarkedDone: (updated: Maintenance) => void;
};

const INPUT_CLASS =
  "bg-zinc-50/50 border-zinc-200 text-sm rounded-xl px-4 py-3 h-auto focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary placeholder:text-zinc-300";

/**
 * "Já fiz" a partir do alerta. Registrar a manutenção vai para o form de nova
 * manutenção, e a regra de superação tira o alerta sozinha. Só marcar como
 * feita reescreve o lembrete na manutenção de origem, sem criar registro.
 */
export function MaintenanceDoneDialog({
  alert,
  vehicleId,
  currentOdometer,
  onClose,
  onMarkedDone,
}: MaintenanceDoneDialogProps) {
  const router = useRouter();
  const [step, setStep] = useState<"choose" | "next">("choose");
  const [nextOdometer, setNextOdometer] = useState("");
  const [nextDate, setNextDate] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  // O dialog fica montado para a animação de saída rodar. Durante ela o
  // `alert` já é null, então o conteúdo usa o último alerta aberto, e o
  // estado interno zera a cada nova abertura.
  const [prevAlert, setPrevAlert] = useState(alert);
  const [shown, setShown] = useState(alert);
  if (alert !== prevAlert) {
    setPrevAlert(alert);
    if (alert) {
      setShown(alert);
      setStep("choose");
      setNextOdometer("");
      setNextDate("");
      setError("");
    }
  }

  const typeLabel = shown ? MAINTENANCE_TYPE_LABELS[shown.reminderType] : "";

  const handleClose = () => {
    if (saving) return;
    onClose();
  };

  const save = async (next: MaintenanceReminder | null) => {
    if (!shown) return;
    setError("");
    setSaving(true);

    const { maintenance, reminderType } = shown;
    const reminders = replaceReminder(
      maintenance.reminders,
      reminderType,
      next
    );

    const supabase = createClient();
    const res = await supabase
      .from("maintenances")
      .update({ reminders })
      .eq("id", maintenance.id);

    if (res.error) {
      setError(
        isNetworkFailure(res)
          ? SUBMIT_OFFLINE_MESSAGE
          : "Erro ao atualizar o lembrete. Tente novamente."
      );
      setSaving(false);
      return;
    }

    setSaving(false);
    onMarkedDone({ ...maintenance, reminders });
  };

  const handleSaveNext = () => {
    let odometer: number | null = null;
    if (nextOdometer.trim()) {
      const parsed = parseDecimal(nextOdometer);
      if (!parsed || parsed <= 0) {
        setError("Informe um próximo km válido.");
        return;
      }
      if (currentOdometer !== null && parsed <= currentOdometer) {
        setError(
          `O próximo km deve ser maior que o odômetro atual (${currentOdometer.toLocaleString("pt-BR")} km).`
        );
        return;
      }
      odometer = parsed;
    }

    let date: string | null = null;
    if (nextDate) {
      if (nextDate <= getBrasiliaToday()) {
        setError("A próxima data deve ser depois de hoje.");
        return;
      }
      date = nextDate;
    }

    if (odometer === null && date === null) {
      setError("Informe o próximo km ou a próxima data.");
      return;
    }

    save({ odometer, date });
  };

  return (
    <Dialog
      open={alert !== null}
      onOpenChange={(open) => {
        if (!open) handleClose();
      }}
    >
      <DialogContent showCloseButton={false}>
        {step === "choose" ? (
          <>
            <DialogHeader>
              <DialogTitle>Já fez a {typeLabel.toLowerCase()}?</DialogTitle>
              <DialogDescription>
                Registre a manutenção para guardar valor, oficina e nota no
                histórico, ou só marque como feita para limpar o alerta.
              </DialogDescription>
            </DialogHeader>
            {/* Três ações não cabem lado a lado nos ~384px do dialog: empilha
                também no desktop, como no celular. */}
            <DialogFooter className="sm:flex-col-reverse">
              <Button
                onClick={() =>
                  router.push(
                    `/vehicles/${vehicleId}/maintenance/new?type=${shown?.reminderType}`
                  )
                }
                className="active:scale-[0.98] transition-all"
              >
                Registrar manutenção
              </Button>
              <Button variant="outline" onClick={() => setStep("next")}>
                Só marcar como feita
              </Button>
              <Button variant="ghost" onClick={handleClose}>
                Cancelar
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Próximo lembrete</DialogTitle>
              <DialogDescription>
                Quando deve ser a próxima {typeLabel.toLowerCase()}? Preencha
                um ou os dois.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div>
                <Label
                  htmlFor="done-next-odometer"
                  className="mb-1.5 text-xs font-medium text-muted-foreground"
                >
                  Próximo km
                </Label>
                <Input
                  id="done-next-odometer"
                  type="text"
                  inputMode="decimal"
                  placeholder={
                    currentOdometer !== null
                      ? `Ex: ${(Math.round(currentOdometer) + 3000).toLocaleString("pt-BR")}`
                      : "Ex: 55000"
                  }
                  value={nextOdometer}
                  onChange={(e) =>
                    setNextOdometer(sanitizeDecimal(e.target.value))
                  }
                  className={`${INPUT_CLASS} tabular-nums`}
                />
              </div>
              <div>
                <Label
                  htmlFor="done-next-date"
                  className="mb-1.5 text-xs font-medium text-muted-foreground"
                >
                  Próxima data
                </Label>
                <Input
                  id="done-next-date"
                  type="date"
                  value={nextDate}
                  onChange={(e) => setNextDate(e.target.value)}
                  className={`w-fit ${INPUT_CLASS}`}
                />
              </div>
              {error && (
                <p className="text-sm text-destructive" role="alert">
                  {error}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button
                onClick={handleSaveNext}
                disabled={saving}
                className="active:scale-[0.98] transition-all"
              >
                {saving ? "Salvando..." : "Salvar lembrete"}
              </Button>
              <Button
                variant="outline"
                onClick={() => save(null)}
                disabled={saving}
              >
                Sem próximo lembrete
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
