"use client";

import { useState } from "react";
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
import { formatDateBR } from "@/lib/date";
import { type Maintenance, type MaintenanceAlert } from "@/lib/maintenance";
import { reminderLabel } from "@/lib/maintenance-format";

type MaintenanceReminderEditDialogProps = {
  reminder: MaintenanceAlert | null;
  currentOdometer: number | null;
  onClose: () => void;
  onSaved: (updated: Maintenance, removed: boolean) => void;
};

/** Ajusta só a meta de um lembrete, sem passar pelo form da manutenção. */
export function MaintenanceReminderEditDialog({
  reminder,
  currentOdometer,
  onClose,
  onSaved,
}: MaintenanceReminderEditDialogProps) {
  const form = useReminderTargetForm({ currentOdometer, onSaved });

  // Mesmo padrão do MaintenanceDoneDialog: mantém o último lembrete visível
  // durante a animação de saída e recarrega a meta a cada abertura.
  const [prev, setPrev] = useState(reminder);
  const [shown, setShown] = useState(reminder);
  if (reminder !== prev) {
    setPrev(reminder);
    if (reminder) {
      setShown(reminder);
      form.reset(reminder.maintenance.reminders?.[reminder.reminderType]);
    }
  }

  const handleClose = () => {
    if (form.saving) return;
    onClose();
  };

  return (
    <Dialog
      open={reminder !== null}
      onOpenChange={(open) => {
        if (!open) handleClose();
      }}
    >
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{shown ? reminderLabel(shown) : ""}</DialogTitle>
          <DialogDescription>
            {shown
              ? `Lembrete da manutenção de ${formatDateBR(shown.maintenance.date)}. `
              : ""}
            Preencha o km, a data ou os dois.
          </DialogDescription>
        </DialogHeader>
        <ReminderTargetFields
          idPrefix="edit-reminder"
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
            className="text-destructive hover:text-destructive"
          >
            Remover lembrete
          </Button>
          <Button variant="ghost" onClick={handleClose} disabled={form.saving}>
            Cancelar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
