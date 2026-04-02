"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { toast } from "sonner";
import { ArrowLeft, AlertTriangle } from "lucide-react";

type Vehicle = {
  id: string;
  name: string;
  type: string;
  fuel_types: string[];
};

type PreviousRefuel = {
  odometer: number;
};

const fuelLabels: Record<string, string> = {
  gasoline: "Gasolina",
  ethanol: "Etanol",
  diesel: "Diesel",
};

export default function NewRefuelPage() {
  const params = useParams();
  const router = useRouter();
  const vehicleId = params.id as string;

  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  const [previousRefuel, setPreviousRefuel] = useState<PreviousRefuel | null>(null);
  const [refuelCount, setRefuelCount] = useState(0);
  const [checkingLimit, setCheckingLimit] = useState(true);
  const [limitReached, setLimitReached] = useState(false);

  const [odometer, setOdometer] = useState("");
  const [liters, setLiters] = useState("");
  const [totalCost, setTotalCost] = useState("");
  const [fuelType, setFuelType] = useState("");
  const today = new Date().toLocaleDateString("en-CA");
  const [date, setDate] = useState(today);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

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

      // Fetch vehicle, previous refuel, and refuel count in parallel
      const [vehicleRes, prevRefuelRes, countRes] = await Promise.all([
        supabase
          .from("vehicles")
          .select("id, name, type, fuel_types")
          .eq("id", vehicleId)
          .eq("user_id", user.id)
          .single(),
        supabase
          .from("refuels")
          .select("odometer")
          .eq("vehicle_id", vehicleId)
          .order("odometer", { ascending: false })
          .limit(1),
        supabase
          .from("refuels")
          .select("*", { count: "exact", head: true })
          .eq("user_id", user.id),
      ]);

      if (!vehicleRes.data) {
        router.push("/dashboard");
        return;
      }

      setVehicle(vehicleRes.data);

      if (prevRefuelRes.data && prevRefuelRes.data.length > 0) {
        setPreviousRefuel(prevRefuelRes.data[0]);
      }

      const count = countRes.count ?? 0;
      setRefuelCount(count);
      if (count >= 5) {
        setLimitReached(true);
      }

      // Pre-select fuel type if vehicle only accepts one
      if (vehicleRes.data.fuel_types.length === 1) {
        setFuelType(vehicleRes.data.fuel_types[0]);
      }

      setCheckingLimit(false);
    }
    fetchData();
  }, [vehicleId, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    const odoVal = parseFloat(odometer);
    const litersVal = parseFloat(liters);
    const costVal = parseFloat(totalCost);

    if (!odoVal || odoVal <= 0) {
      setError("Informe o odômetro atual.");
      return;
    }
    if (previousRefuel && odoVal <= previousRefuel.odometer) {
      setError(
        `Odômetro deve ser maior que o último registro (${Number(previousRefuel.odometer).toLocaleString("pt-BR")} km).`
      );
      return;
    }
    if (!litersVal || litersVal <= 0) {
      setError("Informe a quantidade de litros.");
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

    setLoading(true);

    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      router.push("/login");
      return;
    }

    // Double-check limit
    const { count } = await supabase
      .from("refuels")
      .select("*", { count: "exact", head: true })
      .eq("user_id", user.id);

    if (count !== null && count >= 5) {
      setError("Limite de abastecimentos atingido no plano gratuito.");
      setLoading(false);
      return;
    }

    // Calculate derived fields
    const pricePerLiter = costVal / litersVal;
    let kmPerLiter: number | null = null;
    let kmDriven: number | null = null;

    if (previousRefuel) {
      kmDriven = odoVal - previousRefuel.odometer;
      kmPerLiter = kmDriven / litersVal;
    }

    const { error: insertError } = await supabase.from("refuels").insert({
      vehicle_id: vehicleId,
      user_id: user.id,
      odometer: odoVal,
      liters: litersVal,
      total_cost: costVal,
      fuel_type: fuelType,
      km_per_liter: kmPerLiter,
      price_per_liter: pricePerLiter,
      km_driven: kmDriven,
      notes: notes.trim() || null,
      date,
    });

    if (insertError) {
      setError("Erro ao registrar abastecimento. Tente novamente.");
      setLoading(false);
      return;
    }

    toast.success("Abastecimento registrado!");
    router.push(`/vehicles/${vehicleId}`);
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
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <div className="rounded-full bg-secondary/20 p-4 mb-4">
          <AlertTriangle className="size-8 text-secondary" />
        </div>
        <h2 className="text-lg font-semibold text-foreground mb-2">
          Limite atingido
        </h2>
        <p className="text-sm text-muted-foreground mb-2 max-w-xs">
          O plano gratuito permite até 5 abastecimentos.
        </p>
        <p className="text-sm text-muted-foreground mb-6 max-w-xs">
          Em breve, planos pagos com registros ilimitados!
        </p>
        <Button
          variant="outline"
          render={<Link href={`/vehicles/${vehicleId}`} />}
        >
          <ArrowLeft className="size-4 mr-2" />
          Voltar ao veículo
        </Button>
      </div>
    );
  }

  if (!vehicle) return null;

  // Preview calculated values
  const odoVal = parseFloat(odometer);
  const litersVal = parseFloat(liters);
  const costVal = parseFloat(totalCost);
  const previewKmDriven =
    previousRefuel && odoVal > previousRefuel.odometer
      ? odoVal - previousRefuel.odometer
      : null;
  const previewKmL =
    previewKmDriven && litersVal > 0 ? previewKmDriven / litersVal : null;
  const previewPricePerLiter =
    costVal > 0 && litersVal > 0 ? costVal / litersVal : null;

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
        <h1 className="text-xl font-semibold">Novo abastecimento</h1>
        <p className="text-sm text-muted-foreground">{vehicle.name}</p>
      </div>

      <div className="bg-card rounded-3xl border border-border p-5 shadow-sm">
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Odometer */}
          <div>
            <Label
              htmlFor="odometer"
              className="text-xs font-medium text-muted-foreground mb-1.5"
            >
              Odômetro (km)
            </Label>
            {previousRefuel && (
              <p className="text-xs text-muted-foreground mb-1.5 tabular-nums">
                Último: {Number(previousRefuel.odometer).toLocaleString("pt-BR")} km
              </p>
            )}
            <Input
              id="odometer"
              type="number"
              inputMode="numeric"
              placeholder="Ex: 45000"
              value={odometer}
              onChange={(e) => setOdometer(e.target.value)}
              className={`bg-zinc-50/50 border-zinc-200 text-sm rounded-xl px-4 py-3 h-auto focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary placeholder:text-zinc-300 tabular-nums ${
                previousRefuel && odometer && parseFloat(odometer) <= previousRefuel.odometer
                  ? "border-destructive focus-visible:ring-destructive focus-visible:border-destructive"
                  : ""
              }`}
            />
            {previousRefuel && odometer && parseFloat(odometer) <= previousRefuel.odometer ? (
              <p className="text-[11px] text-destructive mt-1.5">
                O odômetro deve ser maior que o último registro ({Number(previousRefuel.odometer).toLocaleString("pt-BR")} km). Seu veículo andou desde o último abastecimento!
              </p>
            ) : !previousRefuel && refuelCount === 0 ? (
              <p className="text-[11px] text-muted-foreground mt-1.5">
                Este é o primeiro registro — ele servirá como base para calcular o consumo nos próximos.
              </p>
            ) : null}
          </div>

          {/* Liters */}
          <div>
            <Label
              htmlFor="liters"
              className="text-xs font-medium text-muted-foreground mb-1.5"
            >
              Litros abastecidos
            </Label>
            <Input
              id="liters"
              type="number"
              inputMode="decimal"
              step="0.01"
              placeholder="Ex: 42.5"
              value={liters}
              onChange={(e) => setLiters(e.target.value)}
              className="bg-zinc-50/50 border-zinc-200 text-sm rounded-xl px-4 py-3 h-auto focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary placeholder:text-zinc-300 tabular-nums"
            />
          </div>

          {/* Total cost */}
          <div>
            <Label
              htmlFor="total-cost"
              className="text-xs font-medium text-muted-foreground mb-1.5"
            >
              Valor total (R$)
            </Label>
            <Input
              id="total-cost"
              type="number"
              inputMode="decimal"
              step="0.01"
              placeholder="Ex: 250.00"
              value={totalCost}
              onChange={(e) => setTotalCost(e.target.value)}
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
                className={`grid grid-cols-${vehicle.fuel_types.length} gap-3`}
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
                      {fuelLabels[fuel] || fuel}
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
              onChange={(e) => setDate(e.target.value)}
              className="bg-zinc-50/50 border-zinc-200 text-sm rounded-xl px-4 py-3 h-auto focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary"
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
                    <p className="text-[10px] text-muted-foreground">km/L</p>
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
                      R$ {previewPricePerLiter.toFixed(2)}
                    </p>
                    <p className="text-[10px] text-muted-foreground">por litro</p>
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
            {loading ? "Registrando..." : "Registrar abastecimento"}
          </Button>
        </form>
      </div>
    </div>
  );
}
