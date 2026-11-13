import { formatDateBR } from "@/lib/date";
import {
  isReminderable,
  REMINDER_LABELS,
  MAINTENANCE_TYPE_LABELS,
  type MaintenanceAlert,
} from "@/lib/maintenance";

/** "Próxima troca de óleo", com fallback para o rótulo do tipo. */
export function reminderLabel(alert: MaintenanceAlert): string {
  const { reminderType } = alert;
  return isReminderable(reminderType)
    ? REMINDER_LABELS[reminderType]
    : MAINTENANCE_TYPE_LABELS[reminderType];
}

/** A meta cadastrada: "15.000 km / 01/06/2026". */
export function describeReminderTarget(alert: MaintenanceAlert): string {
  const reminder = alert.maintenance.reminders?.[alert.reminderType];
  const parts: string[] = [];
  if (reminder?.odometer != null) {
    parts.push(`${Number(reminder.odometer).toLocaleString("pt-BR")} km`);
  }
  if (reminder?.date) {
    parts.push(formatDateBR(reminder.date));
  }
  return parts.join(" / ");
}

/** Quanto falta (ou quanto passou): "faltam 300 km · 12 dias restantes". */
export function describeAlert(alert: MaintenanceAlert): string {
  const { kmRemaining, daysRemaining } = alert;
  const parts: string[] = [];

  if (kmRemaining !== null) {
    if (kmRemaining <= 0) {
      parts.push(`passou em ${Math.abs(kmRemaining).toLocaleString("pt-BR")} km`);
    } else {
      parts.push(`faltam ${kmRemaining.toLocaleString("pt-BR")} km`);
    }
  }

  if (daysRemaining !== null) {
    const n = Math.abs(daysRemaining);
    const dias = n === 1 ? "dia" : "dias";
    if (daysRemaining < 0) {
      parts.push(`venceu há ${n} ${dias}`);
    } else if (daysRemaining === 0) {
      parts.push("vence hoje");
    } else {
      parts.push(`${n} ${dias} restantes`);
    }
  }

  return parts.join(" · ");
}
