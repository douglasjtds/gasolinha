import { Droplet, Circle, Wrench, type LucideIcon } from "lucide-react";
import {
  normalizeAttachment,
  type MaintenanceAttachment,
} from "@/lib/maintenance-attachments";

export type MaintenanceType = "oil_change" | "tire_change" | "general_inspection";

export const MAINTENANCE_TYPES: MaintenanceType[] = [
  "oil_change",
  "tire_change",
  "general_inspection",
];

export const MAINTENANCE_TYPE_LABELS: Record<MaintenanceType, string> = {
  oil_change: "Troca de óleo",
  tire_change: "Troca de pneus",
  general_inspection: "Revisão geral",
};

export const MAINTENANCE_TYPE_ICONS: Record<MaintenanceType, LucideIcon> = {
  oil_change: Droplet,
  tire_change: Circle,
  general_inspection: Wrench,
};

export type ReminderableType = "oil_change" | "general_inspection";

export const REMINDERABLE_TYPES: ReminderableType[] = [
  "oil_change",
  "general_inspection",
];

export const REMINDER_LABELS: Record<ReminderableType, string> = {
  oil_change: "Próxima troca de óleo",
  general_inspection: "Próxima revisão geral",
};

export function isReminderable(t: MaintenanceType): t is ReminderableType {
  return t === "oil_change" || t === "general_inspection";
}

export type MaintenanceReminder = {
  odometer: number | null;
  date: string | null;
};

export type MaintenanceReminders = Partial<
  Record<MaintenanceType, MaintenanceReminder>
>;

export type Maintenance = {
  id: string;
  vehicle_id: string;
  types: MaintenanceType[];
  date: string;
  odometer: number;
  total_cost: number;
  shop: string | null;
  notes: string | null;
  reminders: MaintenanceReminders | null;
  created_at: string;
  attachments: MaintenanceAttachment[];
  /** Preenchido nas linhas herdadas de uma transferência (só leitura). */
  inherited_from_transfer_id?: string | null;
};

export type MaintenanceAlertStatus = "none" | "upcoming" | "overdue";

export type MaintenanceAlert = {
  maintenance: Maintenance;
  reminderType: MaintenanceType;
  status: MaintenanceAlertStatus;
  kmRemaining: number | null;
  daysRemaining: number | null;
};

export function isMaintenanceType(value: unknown): value is MaintenanceType {
  return (
    typeof value === "string" &&
    (MAINTENANCE_TYPES as string[]).includes(value)
  );
}

export function normalizeMaintenance(raw: unknown): Maintenance | null {
  if (!raw || typeof raw !== "object") {
    console.warn("normalizeMaintenance: ignoring non-object payload", raw);
    return null;
  }
  const r = raw as Record<string, unknown>;

  if (
    typeof r.id !== "string" ||
    typeof r.vehicle_id !== "string" ||
    typeof r.date !== "string" ||
    typeof r.created_at !== "string"
  ) {
    console.warn("normalizeMaintenance: missing required string fields", r.id);
    return null;
  }

  const odometer = Number(r.odometer);
  const total_cost = Number(r.total_cost);
  if (!Number.isFinite(odometer) || !Number.isFinite(total_cost)) {
    console.warn("normalizeMaintenance: invalid numeric fields", r.id);
    return null;
  }

  const types = Array.isArray(r.types) ? r.types.filter(isMaintenanceType) : [];
  if (types.length === 0) {
    console.warn(
      "normalizeMaintenance: no valid maintenance types",
      r.id,
      r.types
    );
    return null;
  }

  const shop = typeof r.shop === "string" ? r.shop : null;
  const notes = typeof r.notes === "string" ? r.notes : null;
  const reminders =
    r.reminders && typeof r.reminders === "object"
      ? (r.reminders as MaintenanceReminders)
      : null;

  // Vem do embed `maintenance_attachments(*)`, ou de `attachments` no cache
  // local. Cache antigo não tem nenhum dos dois: lista vazia.
  const rawAttachments = Array.isArray(r.maintenance_attachments)
    ? r.maintenance_attachments
    : Array.isArray(r.attachments)
      ? r.attachments
      : [];
  const attachments = rawAttachments
    .map(normalizeAttachment)
    .filter((a): a is MaintenanceAttachment => a !== null)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));

  return {
    id: r.id,
    vehicle_id: r.vehicle_id,
    types,
    date: r.date,
    odometer,
    total_cost,
    shop,
    notes,
    reminders,
    created_at: r.created_at,
    attachments,
    inherited_from_transfer_id:
      typeof r.inherited_from_transfer_id === "string"
        ? r.inherited_from_transfer_id
        : null,
  };
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const ODOMETER_WARNING_THRESHOLD = 500;
const DATE_WARNING_THRESHOLD_DAYS = 30;

function parseISODateToUTC(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function computeReminderAlert(
  maintenance: Maintenance,
  reminderType: MaintenanceType,
  reminder: MaintenanceReminder,
  currentOdometer: number | null,
  today: string
): MaintenanceAlert {
  const hasOdometer =
    reminder.odometer !== null && reminder.odometer !== undefined;
  const hasDate = reminder.date !== null && reminder.date !== undefined;

  if (!hasOdometer && !hasDate) {
    return {
      maintenance,
      reminderType,
      status: "none",
      kmRemaining: null,
      daysRemaining: null,
    };
  }

  let kmRemaining: number | null = null;
  if (hasOdometer && currentOdometer !== null) {
    kmRemaining = Number(reminder.odometer) - currentOdometer;
  }

  let daysRemaining: number | null = null;
  if (hasDate) {
    const next = parseISODateToUTC(reminder.date as string);
    const ref = parseISODateToUTC(today);
    daysRemaining = Math.round((next.getTime() - ref.getTime()) / MS_PER_DAY);
  }

  const isOverdueByKm = kmRemaining !== null && kmRemaining <= 0;
  const isOverdueByDate = daysRemaining !== null && daysRemaining < 0;

  if (isOverdueByKm || isOverdueByDate) {
    return {
      maintenance,
      reminderType,
      status: "overdue",
      kmRemaining,
      daysRemaining,
    };
  }

  const isUpcomingByKm =
    kmRemaining !== null && kmRemaining <= ODOMETER_WARNING_THRESHOLD;
  const isUpcomingByDate =
    daysRemaining !== null && daysRemaining <= DATE_WARNING_THRESHOLD_DAYS;

  if (isUpcomingByKm || isUpcomingByDate) {
    return {
      maintenance,
      reminderType,
      status: "upcoming",
      kmRemaining,
      daysRemaining,
    };
  }

  return {
    maintenance,
    reminderType,
    status: "none",
    kmRemaining,
    daysRemaining,
  };
}

export function computeRemindersForMaintenance(
  maintenance: Maintenance,
  currentOdometer: number | null,
  today: string
): MaintenanceAlert[] {
  const reminders = maintenance.reminders;
  if (!reminders) return [];

  const alerts: MaintenanceAlert[] = [];
  for (const type of REMINDERABLE_TYPES) {
    const reminder = reminders[type];
    if (!reminder) continue;
    alerts.push(
      computeReminderAlert(maintenance, type, reminder, currentOdometer, today)
    );
  }
  return alerts;
}

function isLaterThan(a: Maintenance, b: Maintenance): boolean {
  if (a.date !== b.date) return a.date > b.date;
  if (a.odometer !== b.odometer) return a.odometer > b.odometer;
  // Mesma data e mesmo km: quem foi registrado depois é o serviço refeito.
  return a.created_at > b.created_at;
}

/**
 * Um lembrete deixa de valer quando o serviço foi feito de novo: existe uma
 * manutenção posterior que inclui o mesmo tipo. Sem isso, o lembrete da
 * manutenção antiga continuaria alertando para sempre.
 */
export function isReminderSuperseded(
  maintenance: Maintenance,
  reminderType: MaintenanceType,
  all: Maintenance[]
): boolean {
  return findSupersedingMaintenance(maintenance, reminderType, all) !== null;
}

/**
 * A manutenção que refez o serviço, ou `null` se o lembrete ainda vale. Com
 * várias posteriores, devolve a mais antiga: foi ela que cumpriu o lembrete.
 */
export function findSupersedingMaintenance(
  maintenance: Maintenance,
  reminderType: MaintenanceType,
  all: Maintenance[]
): Maintenance | null {
  let found: Maintenance | null = null;
  for (const other of all) {
    if (
      other.id !== maintenance.id &&
      other.types.includes(reminderType) &&
      isLaterThan(other, maintenance) &&
      (found === null || isLaterThan(found, other))
    ) {
      found = other;
    }
  }
  return found;
}

export type ReminderEntry = MaintenanceAlert & {
  supersededBy: Maintenance | null;
};

const STATUS_ORDER: Record<MaintenanceAlertStatus, number> = {
  overdue: 0,
  upcoming: 1,
  none: 2,
};

/** Menor folga entre km e dias; quem não tem nenhum dos dois vai para o fim. */
function urgency(a: MaintenanceAlert): number {
  const values = [a.kmRemaining, a.daysRemaining].filter(
    (v): v is number => v !== null
  );
  return values.length > 0 ? Math.min(...values) : Infinity;
}

/**
 * Todos os lembretes do veículo, vencendo ou não. Os que valem vêm primeiro,
 * do mais urgente ao mais folgado; os superados vêm depois, como histórico,
 * da manutenção mais recente para a mais antiga.
 */
export function listReminders(
  maintenances: Maintenance[],
  currentOdometer: number | null,
  today: string
): ReminderEntry[] {
  const entries: ReminderEntry[] = maintenances
    .flatMap((m) => computeRemindersForMaintenance(m, currentOdometer, today))
    .filter((a) => {
      const r = a.maintenance.reminders?.[a.reminderType];
      return r != null && (r.odometer != null || r.date != null);
    })
    .map((a) => ({
      ...a,
      supersededBy: findSupersedingMaintenance(
        a.maintenance,
        a.reminderType,
        maintenances
      ),
    }));

  const active = entries
    .filter((e) => e.supersededBy === null)
    .sort(
      (a, b) =>
        STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
        urgency(a) - urgency(b)
    );
  const history = entries
    .filter((e) => e.supersededBy !== null)
    .sort((a, b) =>
      isLaterThan(a.maintenance, b.maintenance)
        ? -1
        : isLaterThan(b.maintenance, a.maintenance)
          ? 1
          : 0
    );
  return [...active, ...history];
}

export function getPendingAlerts(
  maintenances: Maintenance[],
  currentOdometer: number | null,
  today: string
): MaintenanceAlert[] {
  return maintenances
    .flatMap((m) => computeRemindersForMaintenance(m, currentOdometer, today))
    .filter(
      (a) =>
        a.status !== "none" &&
        !isReminderSuperseded(a.maintenance, a.reminderType, maintenances)
    );
}

/**
 * Lembretes depois de "já fiz" sem registrar a manutenção: o tipo recebe a
 * nova meta ou some. Sem nenhum lembrete sobrando, vira `null`, como no form.
 */
export function replaceReminder(
  reminders: MaintenanceReminders | null,
  reminderType: MaintenanceType,
  next: MaintenanceReminder | null
): MaintenanceReminders | null {
  const result: MaintenanceReminders = { ...(reminders ?? {}) };
  if (next) result[reminderType] = next;
  else delete result[reminderType];
  return Object.keys(result).length > 0 ? result : null;
}

// --- Form utilities ---

export function sanitizeDecimal(value: string): string {
  return value.replace(/[^0-9.,]/g, "");
}

export function parseDecimal(value: string): number {
  return parseFloat(value.replace(",", "."));
}

export type MaintenanceFormValues = {
  types: MaintenanceType[];
  date: string;
  odometer: string;
  totalCost: string;
  shop: string;
  notes: string;
  oilNextOdometer: string;
  oilNextDate: string;
  inspectionNextOdometer: string;
  inspectionNextDate: string;
};

export type ParsedMaintenance = {
  types: MaintenanceType[];
  date: string;
  odometer: number;
  totalCost: number;
  shop: string | null;
  notes: string | null;
  reminders: MaintenanceReminders | null;
};

export function maintenanceToFormValues(m: Maintenance): MaintenanceFormValues {
  const reminders = m.reminders;
  const oil = reminders?.oil_change;
  const inspection = reminders?.general_inspection;
  return {
    types: m.types.length > 0 ? m.types : ["oil_change"],
    date: m.date,
    odometer: String(m.odometer),
    totalCost: String(m.total_cost),
    shop: m.shop ?? "",
    notes: m.notes ?? "",
    oilNextOdometer: oil?.odometer != null ? String(oil.odometer) : "",
    oilNextDate: oil?.date ?? "",
    inspectionNextOdometer:
      inspection?.odometer != null ? String(inspection.odometer) : "",
    inspectionNextDate: inspection?.date ?? "",
  };
}

/**
 * Coloca a manutenção salva na lista em cache da tela do veículo, por cima da
 * versão antiga se houver. Campos que o registro salvo não traz (os anexos,
 * que vêm de outra tabela) ficam como estavam no cache.
 *
 * Existe porque a tela do veículo mostra o cache primeiro e, se a busca no
 * servidor falhar (rede móvel instável), fica com ele. Sem isto, depois de
 * registrar a troca de óleo pelo alerta vencido, o alerta antigo continuava na
 * tela: o cache não sabia da manutenção nova que o supera.
 */
export function upsertCachedMaintenance<T extends { id: unknown }>(
  cached: T[] | undefined,
  saved: T
): T[] {
  const list = cached ?? [];
  const previous = list.find((m) => m.id === saved.id);
  if (!previous) return [saved, ...list];
  return list.map((m) => (m.id === saved.id ? { ...previous, ...saved } : m));
}
