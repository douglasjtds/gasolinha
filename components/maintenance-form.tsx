"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DecimalInput } from "@/components/decimal-input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { ArrowLeft } from "lucide-react";
import { getBrasiliaToday } from "@/lib/date";
import {
  MAINTENANCE_TYPES,
  MAINTENANCE_TYPE_LABELS,
  MAINTENANCE_TYPE_ICONS,
  parseDecimal,
  sanitizeDecimal,
  type MaintenanceFormValues,
  type MaintenanceReminders,
  type MaintenanceType,
  type ParsedMaintenance,
} from "@/lib/maintenance";
import type {
  MaintenanceAttachment,
  PendingAttachment,
} from "@/lib/maintenance-attachments";
import {
  MaintenanceAttachmentsField,
  type AttachmentDraft,
} from "@/components/maintenance-attachments-field";

type Vehicle = {
  id: string;
  model: string;
  nickname: string | null;
};

type MaintenanceFormProps = {
  vehicle: Vehicle;
  title: string;
  submitLabel: string;
  loadingLabel: string;
  successMessage: string;
  initialValues?: MaintenanceFormValues;
  lastOdometer?: number | null;
  initialAttachments?: MaintenanceAttachment[];
  onSubmit: (
    values: ParsedMaintenance,
    attachments: AttachmentChanges
  ) => Promise<{ error?: string; warning?: string }>;
};

export type AttachmentChanges = {
  newFiles: PendingAttachment[];
  removed: MaintenanceAttachment[];
};

export const EMPTY_VALUES: Omit<MaintenanceFormValues, "date"> = {
  types: ["oil_change"],
  odometer: "",
  totalCost: "",
  shop: "",
  notes: "",
  oilNextOdometer: "",
  oilNextDate: "",
  inspectionNextOdometer: "",
  inspectionNextDate: "",
};

export function MaintenanceForm({
  vehicle,
  title,
  submitLabel,
  loadingLabel,
  successMessage,
  initialValues,
  lastOdometer,
  initialAttachments = [],
  onSubmit,
}: MaintenanceFormProps) {
  const router = useRouter();
  const today = getBrasiliaToday();
  const init: MaintenanceFormValues =
    initialValues ?? { ...EMPTY_VALUES, date: today };

  const [types, setTypes] = useState<MaintenanceType[]>(init.types);
  const [date, setDate] = useState(init.date);
  const [odometer, setOdometer] = useState(init.odometer);
  const [totalCost, setTotalCost] = useState(init.totalCost);
  const [shop, setShop] = useState(init.shop);
  const [notes, setNotes] = useState(init.notes);
  const [oilNextOdometer, setOilNextOdometer] = useState(init.oilNextOdometer);
  const [oilNextDate, setOilNextDate] = useState(init.oilNextDate);
  const [inspectionNextOdometer, setInspectionNextOdometer] = useState(
    init.inspectionNextOdometer
  );
  const [inspectionNextDate, setInspectionNextDate] = useState(
    init.inspectionNextDate
  );
  const [attachments, setAttachments] = useState<AttachmentDraft[]>(() =>
    initialAttachments.map((a) => ({
      kind: "existing",
      key: a.id,
      attachment: a,
    }))
  );
  const [processingFiles, setProcessingFiles] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const toggleType = (t: MaintenanceType) => {
    setTypes((prev) =>
      prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]
    );
  };

  const hasOil = types.includes("oil_change");
  const hasInspection = types.includes("general_inspection");
  const onlyTires = types.length > 0 && !hasOil && !hasInspection;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (types.length === 0) {
      setError("Selecione pelo menos um tipo de manutenção.");
      return;
    }

    const odoVal = parseDecimal(odometer);
    const costVal = parseDecimal(totalCost);

    if (!odoVal || odoVal <= 0) {
      setError("Informe o odômetro.");
      return;
    }
    if (!costVal || costVal <= 0) {
      setError("Informe o valor total.");
      return;
    }
    if (!date) {
      setError("Informe a data.");
      return;
    }
    if (date > today) {
      setError("A data não pode ser futura.");
      return;
    }

    const reminders: MaintenanceReminders = {};

    const parseReminder = (
      label: string,
      nextOdo: string,
      nextDate: string
    ): { odometer: number | null; date: string | null } | null | "error" => {
      let odometerVal: number | null = null;
      if (nextOdo.trim()) {
        const parsed = parseDecimal(nextOdo);
        if (!parsed || parsed <= 0) {
          setError(`Informe um próximo km válido para ${label}.`);
          return "error";
        }
        if (parsed <= odoVal) {
          setError(
            `O próximo km de ${label} deve ser maior que o odômetro atual.`
          );
          return "error";
        }
        odometerVal = parsed;
      }

      let dateVal: string | null = null;
      if (nextDate.trim()) {
        if (nextDate <= date) {
          setError(
            `A próxima data de ${label} deve ser posterior à data do serviço.`
          );
          return "error";
        }
        dateVal = nextDate;
      }

      if (odometerVal === null && dateVal === null) return null;
      return { odometer: odometerVal, date: dateVal };
    };

    if (hasOil) {
      const r = parseReminder("troca de óleo", oilNextOdometer, oilNextDate);
      if (r === "error") return;
      if (r) reminders.oil_change = r;
    }
    if (hasInspection) {
      const r = parseReminder(
        "revisão geral",
        inspectionNextOdometer,
        inspectionNextDate
      );
      if (r === "error") return;
      if (r) reminders.general_inspection = r;
    }

    const remindersPayload =
      Object.keys(reminders).length > 0 ? reminders : null;

    setLoading(true);

    const keptIds = new Set(
      attachments.flatMap((d) => (d.kind === "existing" ? [d.attachment.id] : []))
    );
    const result = await onSubmit(
      {
        types,
        date,
        odometer: odoVal,
        totalCost: costVal,
        shop: shop.trim() || null,
        notes: notes.trim() || null,
        reminders: remindersPayload,
      },
      {
        newFiles: attachments.flatMap((d) => (d.kind === "new" ? [d.pending] : [])),
        removed: initialAttachments.filter((a) => !keptIds.has(a.id)),
      }
    );

    if (result.error) {
      setError(result.error);
      setLoading(false);
      return;
    }

    if (result.warning) toast.warning(result.warning);
    else toast.success(successMessage);
    router.push(`/vehicles/${vehicle.id}?tab=maintenance`);
  };

  return (
    <div className="max-w-[480px] mx-auto">
      <div className="mb-6">
        <Button
          variant="ghost"
          size="sm"
          render={<Link href={`/vehicles/${vehicle.id}`} />}
          className="text-muted-foreground -ml-2 mb-2"
        >
          <ArrowLeft className="size-4 mr-1" />
          Voltar
        </Button>
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="text-sm text-muted-foreground">{vehicle.model}</p>
        {vehicle.nickname && (
          <p className="text-xs text-muted-foreground">{vehicle.nickname}</p>
        )}
      </div>

      <div className="bg-card rounded-3xl border border-border p-5 shadow-sm">
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Types */}
          <div>
            <Label className="text-xs font-medium text-muted-foreground mb-2.5 block">
              Tipo{" "}
              <span className="text-muted-foreground/60">
                (selecione um ou mais)
              </span>
            </Label>
            <div
              role="group"
              aria-label="Tipos de manutenção"
              className="grid grid-cols-3 gap-3"
            >
              {MAINTENANCE_TYPES.map((t) => {
                const isSelected = types.includes(t);
                const Icon = MAINTENANCE_TYPE_ICONS[t];
                return (
                  <label
                    key={t}
                    className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 p-3 cursor-pointer transition-colors text-xs font-medium text-center ${
                      isSelected
                        ? "border-primary bg-primary/5 text-primary"
                        : "border-zinc-200 hover:border-zinc-300 text-foreground"
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={isSelected}
                      onChange={() => toggleType(t)}
                    />
                    <Icon className="size-5" />
                    <span className="leading-tight">
                      {MAINTENANCE_TYPE_LABELS[t]}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Date */}
          <div>
            <Label
              htmlFor="date"
              className="text-xs font-medium text-muted-foreground mb-1.5"
            >
              Data
            </Label>
            <Input
              id="date"
              type="date"
              value={date}
              max={today}
              onChange={(e) => {
                const v = e.target.value;
                setDate(v && v > today ? today : v);
              }}
              className="w-fit bg-zinc-50/50 border-zinc-200 text-sm rounded-xl px-4 py-3 h-auto focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary"
            />
          </div>

          {/* Odometer */}
          <div>
            <Label
              htmlFor="odometer"
              className="text-xs font-medium text-muted-foreground mb-1.5"
            >
              Odômetro (km)
            </Label>
            {lastOdometer != null && (
              <p className="text-xs text-muted-foreground mb-1.5 tabular-nums">
                Último registro: {lastOdometer.toLocaleString("pt-BR")} km
              </p>
            )}
            <Input
              id="odometer"
              type="text"
              inputMode="decimal"
              placeholder="Ex: 45000"
              value={odometer}
              onChange={(e) => setOdometer(sanitizeDecimal(e.target.value))}
              className="bg-zinc-50/50 border-zinc-200 text-sm rounded-xl px-4 py-3 h-auto focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary placeholder:text-zinc-300 tabular-nums"
            />
          </div>

          {/* Total cost */}
          <div>
            <Label
              htmlFor="total-cost"
              className="text-xs font-medium text-muted-foreground mb-1.5"
            >
              Valor (R$)
            </Label>
            <DecimalInput
              id="total-cost"
              decimals={2}
              placeholder="Ex: 250,00"
              value={totalCost}
              maskedPlaceholder="Ex: 250,00"
              onValueChange={setTotalCost}
              className="bg-zinc-50/50 border-zinc-200 text-sm rounded-xl px-4 py-3 h-auto focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary placeholder:text-zinc-300 tabular-nums"
            />
          </div>

          {/* Shop */}
          <div>
            <Label
              htmlFor="shop"
              className="text-xs font-medium text-muted-foreground mb-1.5"
            >
              Oficina{" "}
              <span className="text-muted-foreground/60">(opcional)</span>
            </Label>
            <Input
              id="shop"
              type="text"
              placeholder="Ex: Think8 Garage"
              value={shop}
              onChange={(e) => setShop(e.target.value)}
              className="bg-zinc-50/50 border-zinc-200 text-sm rounded-xl px-4 py-3 h-auto focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary placeholder:text-zinc-300"
            />
          </div>

          {/* Notes */}
          <div>
            <Label
              htmlFor="notes"
              className="text-xs font-medium text-muted-foreground mb-1.5"
            >
              Observações{" "}
              <span className="text-muted-foreground/60">(opcional)</span>
            </Label>
            <Input
              id="notes"
              type="text"
              placeholder="Ex: Óleo sintético 5W30"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="bg-zinc-50/50 border-zinc-200 text-sm rounded-xl px-4 py-3 h-auto focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary placeholder:text-zinc-300"
            />
          </div>

          {/* Attachments */}
          <MaintenanceAttachmentsField
            drafts={attachments}
            onChange={setAttachments}
            onProcessingChange={setProcessingFiles}
          />

          {/* Reminders */}
          {(hasOil || hasInspection) && (
            <div className="rounded-xl bg-muted/30 border border-border p-4 space-y-5">
              {hasOil && (
                <ReminderFields
                  title="Próxima troca de óleo"
                  idPrefix="oil"
                  odometer={oilNextOdometer}
                  date={oilNextDate}
                  onOdometerChange={(v) => setOilNextOdometer(sanitizeDecimal(v))}
                  onDateChange={setOilNextDate}
                />
              )}
              {hasInspection && (
                <ReminderFields
                  title="Próxima revisão geral"
                  idPrefix="inspection"
                  odometer={inspectionNextOdometer}
                  date={inspectionNextDate}
                  onOdometerChange={(v) =>
                    setInspectionNextOdometer(sanitizeDecimal(v))
                  }
                  onDateChange={setInspectionNextDate}
                />
              )}
            </div>
          )}
          {onlyTires && (
            <p className="text-xs text-muted-foreground">
              Troca de pneus não precisa de lembrete agendado.
            </p>
          )}

          {/* Error */}
          {error && <p className="text-sm text-destructive">{error}</p>}

          {/* Submit */}
          <Button
            type="submit"
            disabled={loading || processingFiles}
            className="w-full py-3 h-auto rounded-xl text-sm font-medium active:scale-[0.98] transition-all"
          >
            {loading ? loadingLabel : submitLabel}
          </Button>
        </form>
      </div>
    </div>
  );
}

type ReminderFieldsProps = {
  title: string;
  idPrefix: string;
  odometer: string;
  date: string;
  onOdometerChange: (value: string) => void;
  onDateChange: (value: string) => void;
};

function ReminderFields({
  title,
  idPrefix,
  odometer,
  date,
  onOdometerChange,
  onDateChange,
}: ReminderFieldsProps) {
  return (
    <div className="space-y-3">
      <div>
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-muted-foreground mt-0.5">
          Avisamos você quando chegar perto. Preencha só o km, só a data, ou ambos.
        </p>
      </div>

      <div>
        <Label
          htmlFor={`${idPrefix}-next-odometer`}
          className="text-xs font-medium text-muted-foreground mb-1.5"
        >
          Próximo km{" "}
          <span className="text-muted-foreground/60">(opcional)</span>
        </Label>
        <Input
          id={`${idPrefix}-next-odometer`}
          type="text"
          inputMode="decimal"
          placeholder="Ex: 55000"
          value={odometer}
          onChange={(e) => onOdometerChange(e.target.value)}
          className="bg-zinc-50/50 border-zinc-200 text-sm rounded-xl px-4 py-3 h-auto focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary placeholder:text-zinc-300 tabular-nums"
        />
      </div>

      <div>
        <Label
          htmlFor={`${idPrefix}-next-date`}
          className="text-xs font-medium text-muted-foreground mb-1.5"
        >
          Próxima data{" "}
          <span className="text-muted-foreground/60">(opcional)</span>
        </Label>
        <Input
          id={`${idPrefix}-next-date`}
          type="date"
          value={date}
          onChange={(e) => onDateChange(e.target.value)}
          className="w-fit bg-zinc-50/50 border-zinc-200 text-sm rounded-xl px-4 py-3 h-auto focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary"
        />
      </div>
    </div>
  );
}
