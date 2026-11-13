"use client";

import { AlertTriangle, ChevronRight, Clock } from "lucide-react";
import { type MaintenanceAlert } from "@/lib/maintenance";
import {
  describeAlert,
  describeReminderTarget,
  reminderLabel,
} from "@/lib/maintenance-format";

type MaintenanceAlertCardProps = {
  alerts: MaintenanceAlert[];
  onSelect: (alert: MaintenanceAlert) => void;
};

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
              const label = reminderLabel(alert);
              const target = describeReminderTarget(alert);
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
                      {target && (
                        <>
                          {" "}
                          <span className="text-muted-foreground">
                            · meta {target}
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
