"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getBrasiliaToday } from "@/lib/date";
import {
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

const INPUT_CLASS =
  "bg-zinc-50/50 border-zinc-200 text-sm rounded-xl px-4 py-3 h-auto focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary placeholder:text-zinc-300";

type Options = {
  currentOdometer: number | null;
  onSaved: (updated: Maintenance, removed: boolean) => void;
};

/**
 * Estado e gravação da meta de um lembrete (próximo km / próxima data). Usado
 * pelo "Já fiz" do alerta e pela edição a partir da lista de lembretes, para
 * as duas telas validarem e gravarem do mesmo jeito.
 */
export function useReminderTargetForm({ currentOdometer, onSaved }: Options) {
  const [nextOdometer, setNextOdometer] = useState("");
  const [nextDate, setNextDate] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const reset = (initial?: MaintenanceReminder | null) => {
    setNextOdometer(initial?.odometer != null ? String(initial.odometer) : "");
    setNextDate(initial?.date ?? "");
    setError("");
  };

  const save = async (
    alert: MaintenanceAlert,
    next: MaintenanceReminder | null
  ) => {
    setError("");
    setSaving(true);

    const { maintenance, reminderType } = alert;
    const reminders = replaceReminder(maintenance.reminders, reminderType, next);

    const supabase = createClient();
    const res = await supabase
      .from("maintenances")
      .update({ reminders })
      .eq("id", maintenance.id);

    setSaving(false);
    if (res.error) {
      setError(
        isNetworkFailure(res)
          ? SUBMIT_OFFLINE_MESSAGE
          : "Erro ao atualizar o lembrete. Tente novamente."
      );
      return;
    }

    onSaved({ ...maintenance, reminders }, next === null);
  };

  const saveNext = (alert: MaintenanceAlert) => {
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

    save(alert, { odometer, date });
  };

  return {
    nextOdometer,
    setNextOdometer,
    nextDate,
    setNextDate,
    error,
    saving,
    reset,
    saveNext,
    remove: (alert: MaintenanceAlert) => save(alert, null),
  };
}

type FieldsProps = {
  idPrefix: string;
  currentOdometer: number | null;
  form: ReturnType<typeof useReminderTargetForm>;
};

export function ReminderTargetFields({
  idPrefix,
  currentOdometer,
  form,
}: FieldsProps) {
  return (
    <div className="space-y-3">
      <div>
        <Label
          htmlFor={`${idPrefix}-next-odometer`}
          className="mb-1.5 text-xs font-medium text-muted-foreground"
        >
          Próximo km
        </Label>
        <Input
          id={`${idPrefix}-next-odometer`}
          type="text"
          inputMode="decimal"
          placeholder={
            currentOdometer !== null
              ? `Ex: ${(Math.round(currentOdometer) + 3000).toLocaleString("pt-BR")}`
              : "Ex: 55000"
          }
          value={form.nextOdometer}
          onChange={(e) => form.setNextOdometer(sanitizeDecimal(e.target.value))}
          className={`${INPUT_CLASS} tabular-nums`}
        />
      </div>
      <div>
        <Label
          htmlFor={`${idPrefix}-next-date`}
          className="mb-1.5 text-xs font-medium text-muted-foreground"
        >
          Próxima data
        </Label>
        <Input
          id={`${idPrefix}-next-date`}
          type="date"
          value={form.nextDate}
          onChange={(e) => form.setNextDate(e.target.value)}
          className={`w-fit ${INPUT_CLASS}`}
        />
      </div>
      {form.error && (
        <p className="text-sm text-destructive" role="alert">
          {form.error}
        </p>
      )}
    </div>
  );
}
