"use client";

import { AlertTriangle, ChevronRight, Clock } from "lucide-react";
import {
  REMINDER_LABELS,
  type MaintenanceAlert,
} from "@/lib/maintenance";
import { formatDateBR } from "@/lib/date";

type MaintenanceAlertCardProps = {
  alerts: MaintenanceAlert[];
  onSelect: (alert: MaintenanceAlert) => void;
};

function describeAlert(alert: MaintenanceAlert): string {
  const { kmRemaining, daysRemaining } = alert;
  const parts: string[] = [];

  if (kmRemaining !== null) {
    if (kmRemaining <= 0) {
      parts.push(
        `passou em ${Math.abs(kmRemaining).toLocaleString("pt-BR")} km`
      );
    } else {
      parts.push(
        `faltam ${kmRemaining.toLocaleString("pt-BR")} km`
      );
    }
  }

  if (daysRemaining !== null) {
    if (daysRemaining < 0) {
      parts.push(
        `venceu há ${Math.abs(daysRemaining)} ${Math.abs(daysRemaining) === 1 ? "dia" : "dias"}`
      );
    } else if (daysRemaining === 0) {
      parts.push("vence hoje");
    } else {
      parts.push(
        `${daysRemaining} ${daysRemaining === 1 ? "dia" : "dias"} restantes`
      );
    }
  }

  return parts.join(" · ");
}

export function MaintenanceAlertCard({
  alerts,
  onSelect,
}: MaintenanceAlertCardProps) {
  if (alerts.length === 0) return null;

  const hasOverdue = alerts.some((a) => a.status === "overdue");
  const Icon = hasOverdue ? AlertTriangle : Clock;
  const tone = hasOverdue
    ? {
        border: "border-destructive/30",
        bg: "bg-destructive/5",
        text: "text-destructive",
        iconBg: "bg-destructive/10",
      }
    : {
        border: "border-secondary/40",
        bg: "bg-secondary/5",
        text: "text-secondary",
        iconBg: "bg-secondary/15",
      };

  const title = hasOverdue
    ? alerts.length === 1
      ? "Manutenção vencida"
      : `${alerts.length} manutenções vencidas`
    : alerts.length === 1
    ? "Manutenção próxima"
    : `${alerts.length} manutenções próximas`;

  return (
    <div
      className={`mb-6 rounded-2xl border ${tone.border} ${tone.bg} p-4`}
      role="alert"
    >
      <div className="flex items-start gap-3">
        <div className={`rounded-lg ${tone.iconBg} p-2 shrink-0`}>
          <Icon className={`size-4 ${tone.text}`} />
        </div>
        <div className="min-w-0 flex-1">
          <p className={`text-sm font-semibold ${tone.text}`}>{title}</p>
          <ul className="mt-1 -mx-2">
            {alerts.map((alert) => {
              const { maintenance, reminderType } = alert;
              const label =
                reminderType === "oil_change" ||
                reminderType === "general_inspection"
                  ? REMINDER_LABELS[reminderType]
                  : reminderType;
              const reminder = maintenance.reminders?.[reminderType];
              const basis: string[] = [];
              if (reminder?.odometer != null) {
                basis.push(
                  `${Number(reminder.odometer).toLocaleString("pt-BR")} km`
                );
              }
              if (reminder?.date) {
                basis.push(formatDateBR(reminder.date));
              }
              return (
                <li key={`${maintenance.id}-${reminderType}`}>
                  <button
                    type="button"
                    onClick={() => onSelect(alert)}
                    className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-foreground/80 transition-colors hover:bg-foreground/5 active:bg-foreground/10"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="font-medium text-foreground">
                        {label}
                      </span>
                      {basis.length > 0 && (
                        <>
                          {" "}
                          <span className="text-muted-foreground">
                            · meta {basis.join(" / ")}
                          </span>
                        </>
                      )}
                      {" · "}
                      <span className={tone.text}>{describeAlert(alert)}</span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Já fez? Toque no lembrete para marcar.
          </p>
        </div>
      </div>
    </div>
  );
}
