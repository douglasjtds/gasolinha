"use client";

import { useState, useEffect, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { calculateDerivedFields } from "@/lib/refuel-calculations";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DecimalInput } from "@/components/decimal-input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { toast } from "sonner";
import { ArrowLeft } from "lucide-react";
import { getBrasiliaToday } from "@/lib/date";
import { formatBRL } from "@/lib/currency";
import { fuelLabel, fuelUnit, isGasFuel } from "@/lib/fuel-rules";
import { LoadErrorState } from "@/components/load-error";
import { isInherited } from "@/lib/vehicle-transfer";
import {
  SUBMIT_OFFLINE_MESSAGE,
  dataOrThrow,
  isNetworkFailure,
  maybeOrThrow,
  getCurrentUser,
} from "@/lib/supabase-result";

type Vehicle = {
  id: string;
  model: string;
  nickname: string | null;
  type: string;
  fuel_types: string[];
};

type RefuelRecord = {
  id: string;
  odometer: number;
  liters: number;
  total_cost: number;
  fuel_type: string;
  notes: string | null;
  date: string;
};

type Neighbor = {
  id: string;
  odometer: number;
  liters: number;
  total_cost: number;
  inherited_from_transfer_id?: string | null;
};

// O RadioGroup tem no máximo 4 opções; classe dinâmica (`grid-cols-${n}`)
// não é gerada pelo Tailwind, então o mapa precisa ser estático.
const FUEL_GRID_COLS: Record<number, string> = {
  2: "grid-cols-2",
  3: "grid-cols-3",
  4: "grid-cols-2",
};

type OdometerMode = "total" | "partial";
const ODOMETER_MODE_KEY = "gasolinha:odometer-input-mode";
const SWIPE_THRESHOLD_PX = 50;

export default function EditRefuelPage() {
  const params = useParams();
  const router = useRouter();
  const vehicleId = params.id as string;
  const refuelId = params.refuelId as string;

  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  const [originalRefuel, setOriginalRefuel] = useState<RefuelRecord | null>(null);
  const [previousRefuel, setPreviousRefuel] = useState<Neighbor | null>(null);
  const [nextRefuel, setNextRefuel] = useState<Neighbor | null>(null);
  const [pageLoading, setPageLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const [odometer, setOdometer] = useState("");
  const [partialOdometer, setPartialOdometer] = useState("");
  const [odometerMode, setOdometerMode] = useState<OdometerMode>("total");
  const [liters, setLiters] = useState("");
  const [totalCost, setTotalCost] = useState("");
  const [fuelType, setFuelType] = useState("");
  const [date, setDate] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const today = getBrasiliaToday();
  const sanitizeDecimal = (value: string) => value.replace(/[^0-9.,]/g, "");
  const toNumber = (value: string) => parseFloat(value.replace(",", "."));

  const handleModeChange = (mode: OdometerMode) => {
    setOdometerMode(mode);
    setError("");
    if (typeof window !== "undefined") {
      window.localStorage.setItem(ODOMETER_MODE_KEY, mode);
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (!previousRefuel) return;
    const touch = e.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!previousRefuel || !touchStartRef.current) return;
    const touch = e.changedTouches[0];
    const deltaX = touch.clientX - touchStartRef.current.x;
    const deltaY = touch.clientY - touchStartRef.current.y;
    touchStartRef.current = null;
    if (Math.abs(deltaY) > Math.abs(deltaX)) return;
    if (Math.abs(deltaX) < SWIPE_THRESHOLD_PX) return;
    if (deltaX < 0 && odometerMode !== "partial") {
      handleModeChange("partial");
    } else if (deltaX > 0 && odometerMode !== "total") {
      handleModeChange("total");
    }
  };

  useEffect(() => {
    let cancelled = false;

    async function fetchData() {
      setLoadError(false);
      setPageLoading(true);

      try {
        const supabase = createClient();
        const user = await getCurrentUser(supabase);
        if (!user) {
          router.push("/login");
          return;
        }

        // Fetch vehicle and refuel in parallel
        const [vehicleRes, refuelRes] = await Promise.all([
          supabase
            .from("vehicles")
            .select("id, model, nickname, type, fuel_types")
            .eq("id", vehicleId)
            .eq("user_id", user.id)
            .single(),
          supabase
            .from("refuels")
            .select("*")
            .eq("id", refuelId)
            .eq("user_id", user.id)
            .single(),
        ]);

        // Só PGRST116 é "não existe"; queda de rede vira LoadError.
        const vehicleData = maybeOrThrow(vehicleRes);
        const refuel = maybeOrThrow(refuelRes);
        if (!vehicleData || !refuel) {
          router.push(`/vehicles/${vehicleId}`);
          return;
        }

        // Fetch neighbors by odometer
        const [prevRes, nextRes] = await Promise.all([
          supabase
            .from("refuels")
            .select("id, odometer, liters, total_cost")
            .eq("vehicle_id", vehicleId)
            .eq("user_id", user.id)
            .lt("odometer", refuel.odometer)
            .order("odometer", { ascending: false })
            .limit(1),
          supabase
            .from("refuels")
            .select("id, odometer, liters, total_cost, inherited_from_transfer_id")
            .eq("vehicle_id", vehicleId)
            .eq("user_id", user.id)
            .gt("odometer", refuel.odometer)
            .order("odometer", { ascending: true })
            .limit(1),
        ]);

        // Obrigatórios: sem os vizinhos, a validação de faixa do odômetro some
        // e o km/L do registro não é recalculado.
        const prev = dataOrThrow(prevRes)[0] ?? null;
        const next = dataOrThrow(nextRes)[0] ?? null;
        if (cancelled) return;

        setVehicle(vehicleData);
        setOriginalRefuel(refuel);
        setPreviousRefuel(prev);
        setNextRefuel(next);

        // Pre-fill form
        setOdometer(String(refuel.odometer));
        setLiters(String(refuel.liters));
        setTotalCost(String(refuel.total_cost));
        setFuelType(refuel.fuel_type);
        setDate(refuel.date);
        setNotes(refuel.notes ?? "");

        if (prev) {
          // Store the partial delta so user can toggle to partial and see original input
          setPartialOdometer(String(refuel.odometer - prev.odometer));
          if (typeof window !== "undefined") {
            const savedMode = window.localStorage.getItem(ODOMETER_MODE_KEY);
            if (savedMode === "partial" || savedMode === "total") {
              setOdometerMode(savedMode);
            }
          }
        }

        setPageLoading(false);
      } catch {
        if (cancelled) return;
        setLoadError(true);
        setPageLoading(false);
      }
    }

    fetchData();
    return () => {
      cancelled = true;
    };
  }, [vehicleId, refuelId, router, attempt]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    const usePartial = previousRefuel !== null && odometerMode === "partial";
    let odoVal: number;
    if (usePartial) {
      const partialVal = toNumber(partialOdometer);
      if (!partialVal || partialVal <= 0) {
        setError("Informe os km rodados desde o abastecimento anterior.");
        return;
      }
      odoVal = previousRefuel!.odometer + partialVal;
    } else {
      odoVal = toNumber(odometer);
      if (!odoVal || odoVal <= 0) {
        setError("Informe o odômetro atual.");
        return;
      }
    }
    const litersVal = toNumber(liters);
    const costVal = toNumber(totalCost);

    if (previousRefuel && odoVal <= previousRefuel.odometer) {
      setError(
        `Odômetro deve ser maior que o registro anterior (${Number(previousRefuel.odometer).toLocaleString("pt-BR")} km).`
      );
      return;
    }
    if (nextRefuel && odoVal >= nextRefuel.odometer) {
      setError(
        `Odômetro deve ser menor que o próximo registro (${Number(nextRefuel.odometer).toLocaleString("pt-BR")} km).`
      );
      return;
    }
    if (!litersVal || litersVal <= 0) {
      setError(
        isGasFuel(fuelType)
          ? "Informe a quantidade de m³."
          : "Informe a quantidade de litros."
      );
      return;
    }
    if (!costVal || costVal <= 0) {
      setError("Informe o valor total.");
      return;
    }
    if (!fuelType) {
      setError("Selecione o combustível.");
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

    setLoading(true);

    const supabase = createClient();
    let user;
    try {
      user = await getCurrentUser(supabase);
    } catch {
      // Queda de rede no envio: fica na tela, com tudo o que foi digitado.
      setError(SUBMIT_OFFLINE_MESSAGE);
      setLoading(false);
      return;
    }
    if (!user) {
      router.push("/login");
      return;
    }

    // Calculate derived fields for this refuel
    const derived = calculateDerivedFields(
      { id: refuelId, odometer: odoVal, liters: litersVal, total_cost: costVal },
      previousRefuel
    );

    const updateRes = await supabase
      .from("refuels")
      .update({
        odometer: odoVal,
        liters: litersVal,
        total_cost: costVal,
        fuel_type: fuelType,
        km_per_liter: derived.km_per_liter,
        price_per_liter: derived.price_per_liter,
        km_driven: derived.km_driven,
        notes: notes.trim() || null,
        date,
      })
      .eq("id", refuelId);

    if (updateRes.error) {
      setError(
        isNetworkFailure(updateRes)
          ? SUBMIT_OFFLINE_MESSAGE
          : "Erro ao atualizar abastecimento. Tente novamente."
      );
      setLoading(false);
      return;
    }

    // If odometer or liters changed and there's a next refuel, recalculate it
    // Vizinho herdado é só leitura no banco (inherited_read_only): fica como veio.
    if (nextRefuel && !isInherited(nextRefuel)) {
      const odometerChanged = odoVal !== originalRefuel?.odometer;
      if (odometerChanged) {
        const nextDerived = calculateDerivedFields(
          nextRefuel,
          { odometer: odoVal }
        );
        await supabase
          .from("refuels")
          .update({
            km_driven: nextDerived.km_driven,
            km_per_liter: nextDerived.km_per_liter,
          })
          .eq("id", nextRefuel.id);
      }
    }

    toast.success("Abastecimento atualizado!");
    router.push(`/vehicles/${vehicleId}`);
  };

  if (loadError) {
    return <LoadErrorState onRetry={() => setAttempt((a) => a + 1)} />;
  }

  if (pageLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="size-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!vehicle || !originalRefuel) return null;

  // Preview calculated values
  const usePartialPreview =
    previousRefuel !== null && odometerMode === "partial";
  const partialVal = toNumber(partialOdometer);
  const odoVal = usePartialPreview
    ? previousRefuel!.odometer + (partialVal > 0 ? partialVal : 0)
    : toNumber(odometer);
  const litersVal = toNumber(liters);
  const costVal = toNumber(totalCost);
  const previewKmDriven =
    previousRefuel && odoVal > previousRefuel.odometer
      ? odoVal - previousRefuel.odometer
      : null;
  const previewKmL =
    previewKmDriven && litersVal > 0 ? previewKmDriven / litersVal : null;
  const previewPricePerLiter =
    costVal > 0 && litersVal > 0 ? costVal / litersVal : null;

  return (
    <div className="max-w-120 mx-auto">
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
        <h1 className="text-xl font-semibold">Editar abastecimento</h1>
        <p className="text-sm text-muted-foreground">{vehicle.model}</p>
        {vehicle.nickname && (
          <p className="text-xs text-muted-foreground">{vehicle.nickname}</p>
        )}
      </div>

      <div className="bg-card rounded-3xl border border-border p-5 shadow-sm">
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Odometer */}
          <div
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            className="touch-pan-y"
          >
            <div className="flex items-center justify-between mb-1.5">
              <Label
                htmlFor="odometer"
                className="text-xs font-medium text-muted-foreground"
              >
                {previousRefuel && odometerMode === "partial"
                  ? "Odômetro parcial (km)"
                  : "Odômetro total (km)"}
              </Label>
              {previousRefuel && (
                <div
                  role="group"
                  aria-label="Modo de entrada do odômetro"
                  className="inline-flex items-center rounded-lg bg-zinc-100 p-0.5"
                >
                  {(["total", "partial"] as const).map((mode) => {
                    const isSelected = odometerMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => handleModeChange(mode)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-all ${
                          isSelected
                            ? "bg-white text-secondary shadow-sm"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {mode === "total" ? "Total" : "Parcial"}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            {previousRefuel && (
              <p className="text-xs text-muted-foreground mb-1.5 tabular-nums">
                Anterior: {Number(previousRefuel.odometer).toLocaleString("pt-BR")} km
              </p>
            )}
            {previousRefuel && odometerMode === "partial" ? (
              <DecimalInput
                id="odometer"
                decimals={2}
                placeholder="Ex: 171,5"
                value={partialOdometer}
                maskedPlaceholder="Ex: 171,50"
                onValueChange={setPartialOdometer}
                className={`bg-zinc-50/50 border-zinc-200 text-sm rounded-xl px-4 py-3 h-auto focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary placeholder:text-zinc-300 tabular-nums ${
                  partialOdometer && toNumber(partialOdometer) <= 0
                    ? "border-destructive focus-visible:ring-destructive focus-visible:border-destructive"
                    : ""
                }`}
              />
            ) : (
              <Input
                id="odometer"
                type="text"
                inputMode="decimal"
                placeholder="Ex: 45000"
                value={odometer}
                onChange={(e) => setOdometer(sanitizeDecimal(e.target.value))}
                className={`bg-zinc-50/50 border-zinc-200 text-sm rounded-xl px-4 py-3 h-auto focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary placeholder:text-zinc-300 tabular-nums ${
                  (previousRefuel && odometer && toNumber(odometer) <= previousRefuel.odometer) ||
                  (nextRefuel && odometer && toNumber(odometer) >= nextRefuel.odometer)
                    ? "border-destructive focus-visible:ring-destructive focus-visible:border-destructive"
                    : ""
                }`}
              />
            )}
            {previousRefuel && odometerMode === "partial" ? (
              partialOdometer && toNumber(partialOdometer) > 0 ? (
                nextRefuel && previousRefuel.odometer + toNumber(partialOdometer) >= nextRefuel.odometer ? (
                  <p className="text-[11px] text-destructive mt-1.5">
                    O total ({(previousRefuel.odometer + toNumber(partialOdometer)).toLocaleString("pt-BR")} km) deve ser menor que o próximo registro ({Number(nextRefuel.odometer).toLocaleString("pt-BR")} km).
                  </p>
                ) : (
                  <p className="text-[11px] text-muted-foreground mt-1.5 tabular-nums">
                    Total: {(previousRefuel.odometer + toNumber(partialOdometer)).toLocaleString("pt-BR")} km
                  </p>
                )
              ) : (
                <p className="text-[11px] text-muted-foreground mt-1.5">
                  Quantos km você rodou desde o abastecimento anterior?
                </p>
              )
            ) : previousRefuel && odometer && toNumber(odometer) <= previousRefuel.odometer ? (
              <p className="text-[11px] text-destructive mt-1.5">
                O odômetro deve ser maior que o registro anterior ({Number(previousRefuel.odometer).toLocaleString("pt-BR")} km).
              </p>
            ) : nextRefuel && odometer && toNumber(odometer) >= nextRefuel.odometer ? (
              <p className="text-[11px] text-destructive mt-1.5">
                O odômetro deve ser menor que o próximo registro ({Number(nextRefuel.odometer).toLocaleString("pt-BR")} km).
              </p>
            ) : null}
          </div>

          {/* Total cost */}
          <div>
            <Label
              htmlFor="total-cost"
              className="text-xs font-medium text-muted-foreground mb-1.5"
            >
              Valor do abastecimento (R$)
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

          {/* Liters */}
          <div>
            <Label
              htmlFor="liters"
              className="text-xs font-medium text-muted-foreground mb-1.5"
            >
              {isGasFuel(fuelType) ? "m³ abastecidos" : "Litros abastecidos"}
            </Label>
            <DecimalInput
              id="liters"
              decimals={3}
              placeholder="Ex: 42,5"
              value={liters}
              maskedPlaceholder="Ex: 42,500"
              onValueChange={setLiters}
              className="bg-zinc-50/50 border-zinc-200 text-sm rounded-xl px-4 py-3 h-auto focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary placeholder:text-zinc-300 tabular-nums"
            />
          </div>

          {/* Fuel type */}
          {vehicle.fuel_types.length > 1 && (
            <div>
              <Label className="text-xs font-medium text-muted-foreground mb-2.5 block">
                Combustível
              </Label>
              <RadioGroup
                value={fuelType}
                onValueChange={setFuelType}
                className={`grid ${FUEL_GRID_COLS[vehicle.fuel_types.length] ?? "grid-cols-2"} gap-3`}
              >
                {vehicle.fuel_types.map((fuel) => {
                  const isSelected = fuelType === fuel;
                  return (
                    <label
                      key={fuel}
                      className={`flex items-center justify-center gap-2 rounded-xl border-2 p-3 cursor-pointer transition-colors text-sm font-medium ${
                        isSelected
                          ? "border-primary bg-primary/5 text-primary"
                          : "border-zinc-200 hover:border-zinc-300 text-foreground"
                      }`}
                    >
                      <RadioGroupItem value={fuel} className="sr-only" />
                      {fuelLabel(fuel)}
                    </label>
                  );
                })}
              </RadioGroup>
            </div>
          )}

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
              placeholder="Ex: Tanque cheio, posto Shell"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="bg-zinc-50/50 border-zinc-200 text-sm rounded-xl px-4 py-3 h-auto focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary placeholder:text-zinc-300"
            />
          </div>

          {/* Preview */}
          {(previewKmL !== null || previewPricePerLiter !== null) && (
            <div className="rounded-xl bg-muted/50 border border-border p-4">
              <p className="text-xs font-medium text-muted-foreground mb-2">
                Prévia do cálculo
              </p>
              <div className="grid grid-cols-3 gap-3 text-center">
                {previewKmL !== null && (
                  <div>
                    <p className="text-base font-bold tabular-nums">
                      {previewKmL.toFixed(1)}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      km/{fuelUnit(fuelType)}
                    </p>
                  </div>
                )}
                {previewKmDriven !== null && (
                  <div>
                    <p className="text-base font-bold tabular-nums">
                      {previewKmDriven.toFixed(0)}
                    </p>
                    <p className="text-[10px] text-muted-foreground">km rodados</p>
                  </div>
                )}
                {previewPricePerLiter !== null && (
                  <div>
                    <p className="text-base font-bold tabular-nums">
                      {formatBRL(previewPricePerLiter)}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {isGasFuel(fuelType) ? "por m³" : "por litro"}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Error */}
          {error && <p className="text-sm text-destructive">{error}</p>}

          {/* Submit */}
          <Button
            type="submit"
            disabled={loading}
            className="w-full py-3 h-auto rounded-xl text-sm font-medium active:scale-[0.98] transition-all"
          >
            {loading ? "Salvando..." : "Salvar alterações"}
          </Button>
        </form>
      </div>
    </div>
  );
}
