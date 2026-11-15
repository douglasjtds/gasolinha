"use client";

import { Bell, ChevronRight } from "lucide-react";
import { formatDateBR } from "@/lib/date";
import {
  MAINTENANCE_TYPE_ICONS,
  type Maintenance,
  type MaintenanceAlertStatus,
  type ReminderEntry,
} from "@/lib/maintenance";
import {
  describeAlert,
  describeReminderTarget,
  reminderLabel,
} from "@/lib/maintenance-format";

type MaintenanceRemindersListProps = {
  entries: ReminderEntry[];
  onEdit: (entry: ReminderEntry) => void;
  onOpenMaintenance: (maintenance: Maintenance) => void;
  /** Veículo vendido: a meta não pode mudar, o toque abre a manutenção. */
  readOnly?: boolean;
};

const STATUS_TONE: Record<MaintenanceAlertStatus, string> = {
  overdue: "text-destructive",
  upcoming: "text-secondary",
  none: "text-muted-foreground",
};

const STATUS_LABEL: Record<MaintenanceAlertStatus, string> = {
  overdue: "Vencido",
  upcoming: "Chegando",
  none: "Em dia",
};

function entryKey(e: ReminderEntry) {
  return `${e.maintenance.id}-${e.reminderType}`;
}

/**
 * Todos os lembretes do veículo, não só os que estão vencendo. Os ativos
 * abrem a edição da meta; os superados ficam como histórico e abrem a
 * manutenção de origem, já que mudar a meta deles não teria efeito.
 */
export function MaintenanceRemindersList({
  entries,
  onEdit,
  onOpenMaintenance,
  readOnly = false,
}: MaintenanceRemindersListProps) {
  if (entries.length === 0) return null;

  const active = entries.filter((e) => e.supersededBy === null);
  const history = entries.filter((e) => e.supersededBy !== null);

  return (
    <section className="mb-6" aria-labelledby="reminders-heading">
      <h2 id="reminders-heading" className="text-base font-semibold mb-3">
        Lembretes
        {active.length > 0 && (
          <span className="text-muted-foreground font-normal text-sm ml-2">
            ({active.length})
          </span>
        )}
      </h2>

      {active.length > 0 ? (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {active.map((entry) => {
            const Icon = MAINTENANCE_TYPE_ICONS[entry.reminderType];
            const status = describeAlert(entry);
            return (
              <li key={entryKey(entry)}>
                <button
                  type="button"
                  onClick={() =>
                    readOnly ? onOpenMaintenance(entry.maintenance) : onEdit(entry)
                  }
                  className="flex min-h-11 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/40 active:bg-accent/60"
                >
                  <div className="rounded-lg bg-muted p-2 shrink-0">
                    <Icon className="size-4 text-muted-foreground" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium flex items-center gap-2">
                      <span className="truncate">{reminderLabel(entry)}</span>
                      <span
                        className={`shrink-0 text-[11px] font-semibold ${STATUS_TONE[entry.status]}`}
                      >
                        {STATUS_LABEL[entry.status]}
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground tabular-nums truncate">
                      Meta {describeReminderTarget(entry)}
                    </p>
                    {status && (
                      <p
                        className={`text-xs tabular-nums truncate ${STATUS_TONE[entry.status]}`}
                      >
                        {status}
                      </p>
                    )}
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground/40" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="flex items-center gap-2 rounded-xl border border-dashed border-border bg-muted/30 p-3 text-xs text-muted-foreground">
          <Bell className="size-4 shrink-0" />
          Nenhum lembrete ativo. Cadastre a próxima troca ao registrar uma
          manutenção.
        </div>
      )}

      {active.length > 0 && !readOnly && (
        <p className="mt-2 text-[11px] text-muted-foreground">
          Toque em um lembrete para ajustar a meta.
        </p>
      )}

      {history.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer select-none text-xs font-medium text-muted-foreground py-2">
            Histórico ({history.length})
          </summary>
          <ul className="mt-1 divide-y divide-border overflow-hidden rounded-2xl border border-border opacity-60">
            {history.map((entry) => {
              const Icon = MAINTENANCE_TYPE_ICONS[entry.reminderType];
              return (
                <li key={entryKey(entry)}>
                  <button
                    type="button"
                    onClick={() => onOpenMaintenance(entry.maintenance)}
                    className="flex min-h-11 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-accent/40"
                  >
                    <Icon className="size-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm truncate">{reminderLabel(entry)}</p>
                      <p className="text-xs text-muted-foreground tabular-nums truncate">
                        Meta {describeReminderTarget(entry)}
                        {entry.supersededBy &&
                          ` · refeito em ${formatDateBR(entry.supersededBy.date)}`}
                      </p>
                    </div>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground/40" />
                  </button>
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </section>
  );
}
