"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { ArrowLeft } from "lucide-react";
import { UpsellScreen } from "@/components/upsell-screen";
import {
  PLANS,
  isPlan,
  isUnlimited,
  nextPlan,
  type Plan,
} from "@/lib/plans";
import { getBrasiliaToday } from "@/lib/date";
import {
  MAINTENANCE_TYPES,
  MAINTENANCE_TYPE_LABELS,
  MAINTENANCE_TYPE_ICONS,
  type MaintenanceType,
  type MaintenanceReminders,
} from "@/lib/maintenance";

type Vehicle = {
  id: string;
  model: string;
  nickname: string | null;
};

export default function NewMaintenancePage() {
  const params = useParams();
  const router = useRouter();
  const vehicleId = params.id as string;

  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  const [maintenanceCount, setMaintenanceCount] = useState(0);
  const [checkingLimit, setCheckingLimit] = useState(true);
  const [limitReached, setLimitReached] = useState(false);
  const [plan, setPlan] = useState<Plan>("free");
  const [lastOdometer, setLastOdometer] = useState<number | null>(null);

  const [types, setTypes] = useState<MaintenanceType[]>(["oil_change"]);
  const today = getBrasiliaToday();
  const [date, setDate] = useState(today);
  const [odometer, setOdometer] = useState("");
  const [totalCost, setTotalCost] = useState("");
  const [shop, setShop] = useState("");
  const [notes, setNotes] = useState("");
  const [oilNextOdometer, setOilNextOdometer] = useState("");
  const [oilNextDate, setOilNextDate] = useState("");
  const [inspectionNextOdometer, setInspectionNextOdometer] = useState("");
  const [inspectionNextDate, setInspectionNextDate] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const sanitizeDecimal = (value: string) => value.replace(/[^0-9.,]/g, "");
  const toNumber = (value: string) => parseFloat(value.replace(",", "."));

  const toggleType = (t: MaintenanceType) => {
    setTypes((prev) =>
      prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]
    );
  };

  const hasOil = types.includes("oil_change");
  const hasInspection = types.includes("general_inspection");
  const onlyTires =
    types.length > 0 && !hasOil && !hasInspection;

  useEffect(() => {
    async function fetchData() {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.push("/login");
        return;
      }

      const [vehicleRes, countRes, profileRes, lastRefuelRes, lastMaintRes] =
        await Promise.all([
          supabase
            .from("vehicles")
            .select("id, model, nickname")
            .eq("id", vehicleId)
            .eq("user_id", user.id)
            .single(),
          supabase
            .from("maintenances")
            .select("*", { count: "exact", head: true })
            .eq("vehicle_id", vehicleId),
          supabase
            .from("profiles")
            .select("plan")
            .eq("id", user.id)
            .single(),
          supabase
            .from("refuels")
            .select("odometer")
            .eq("vehicle_id", vehicleId)
            .order("odometer", { ascending: false })
            .limit(1),
          supabase
            .from("maintenances")
            .select("odometer")
            .eq("vehicle_id", vehicleId)
            .order("odometer", { ascending: false })
            .limit(1),
        ]);

      if (!vehicleRes.data) {
        router.push("/dashboard");
        return;
      }

      setVehicle(vehicleRes.data);

      const count = countRes.count ?? 0;
      const userPlan: Plan = isPlan(profileRes.data?.plan)
        ? profileRes.data!.plan
        : "free";
      setMaintenanceCount(count);
      setPlan(userPlan);

      const limit = PLANS[userPlan].maintenanceLimitPerVehicle;
      if (!isUnlimited(limit) && count >= limit) {
        setLimitReached(true);
      }

      const lastRefuelOdo = lastRefuelRes.data?.[0]?.odometer ?? null;
      const lastMaintOdo = lastMaintRes.data?.[0]?.odometer ?? null;
      const last = Math.max(
        Number(lastRefuelOdo ?? 0),
        Number(lastMaintOdo ?? 0)
      );
      setLastOdometer(last > 0 ? last : null);

      setCheckingLimit(false);
    }
    fetchData();
  }, [vehicleId, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (types.length === 0) {
      setError("Selecione pelo menos um tipo de manutenção.");
      return;
    }

    const odoVal = toNumber(odometer);
    const costVal = toNumber(totalCost);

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
        const parsed = toNumber(nextOdo);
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

    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      router.push("/login");
      return;
    }

    // Double-check limit (per vehicle)
    const { count } = await supabase
      .from("maintenances")
      .select("*", { count: "exact", head: true })
      .eq("vehicle_id", vehicleId);

    const limit = PLANS[plan].maintenanceLimitPerVehicle;
    if (!isUnlimited(limit) && count !== null && count >= limit) {
      setError(`Limite de manutenções atingido no plano ${PLANS[plan].name}.`);
      setLoading(false);
      return;
    }

    const { error: insertError } = await supabase.from("maintenances").insert({
      vehicle_id: vehicleId,
      user_id: user.id,
      types,
      date,
      odometer: odoVal,
      total_cost: costVal,
      shop: shop.trim() || null,
      notes: notes.trim() || null,
      reminders: remindersPayload,
    });

    if (insertError) {
      if (insertError.message?.includes("maintenance_limit_reached")) {
        setError(
          `Limite de manutenções atingido no plano ${PLANS[plan].name}. Faça upgrade para continuar.`
        );
      } else {
        setError("Erro ao registrar manutenção. Tente novamente.");
      }
      setLoading(false);
      return;
    }

    toast.success("Manutenção registrada!");
    router.push(`/vehicles/${vehicleId}?tab=maintenance`);
  };

  if (checkingLimit) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="size-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  if (limitReached) {
    return (
      <UpsellScreen
        type="maintenance"
        backHref={`/vehicles/${vehicleId}`}
        usageCount={maintenanceCount}
        usageLimit={PLANS[plan].maintenanceLimitPerVehicle}
        currentPlan={plan}
        targetPlan={nextPlan(plan)}
      />
    );
  }

  if (!vehicle) return null;

  return (
    <div className="max-w-[480px] mx-auto">
      <div className="mb-6">
        <Button
          variant="ghost"
          size="sm"
          render={<Link href={`/vehicles/${vehicleId}`} />}
          className="text-muted-foreground -ml-2 mb-2"
        >
          <ArrowLeft className="size-4 mr-1" />
          Voltar
        </Button>
        <h1 className="text-xl font-semibold">Nova manutenção</h1>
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
            {lastOdometer !== null && (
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
            <Input
              id="total-cost"
              type="text"
              inputMode="decimal"
              placeholder="Ex: 250,00"
              value={totalCost}
              onChange={(e) => setTotalCost(sanitizeDecimal(e.target.value))}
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
            disabled={loading}
            className="w-full py-3 h-auto rounded-xl text-sm font-medium active:scale-[0.98] transition-all"
          >
            {loading ? "Registrando..." : "Registrar manutenção"}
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
