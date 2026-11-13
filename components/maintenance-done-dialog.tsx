"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  ReminderTargetFields,
  useReminderTargetForm,
} from "@/components/reminder-target-form";
import {
  MAINTENANCE_TYPE_LABELS,
  type Maintenance,
  type MaintenanceAlert,
} from "@/lib/maintenance";

type MaintenanceDoneDialogProps = {
  alert: MaintenanceAlert | null;
  vehicleId: string;
  currentOdometer: number | null;
  onClose: () => void;
  onMarkedDone: (updated: Maintenance) => void;
};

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
  const form = useReminderTargetForm({
    currentOdometer,
    onSaved: (updated) => onMarkedDone(updated),
  });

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
      form.reset();
    }
  }

  const typeLabel = shown ? MAINTENANCE_TYPE_LABELS[shown.reminderType] : "";

  const handleClose = () => {
    if (form.saving) return;
    onClose();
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
            <ReminderTargetFields
              idPrefix="done"
              currentOdometer={currentOdometer}
              form={form}
            />
            <DialogFooter>
              <Button
                onClick={() => shown && form.saveNext(shown)}
                disabled={form.saving}
                className="active:scale-[0.98] transition-all"
              >
                {form.saving ? "Salvando..." : "Salvar lembrete"}
              </Button>
              <Button
                variant="outline"
                onClick={() => shown && form.remove(shown)}
                disabled={form.saving}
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
