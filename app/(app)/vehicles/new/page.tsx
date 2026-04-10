"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { toast } from "sonner";
import { Car, Bike, Truck, ArrowLeft } from "lucide-react";
import { UpsellScreen } from "@/components/upsell-screen";
import {
  PLANS,
  isPlan,
  isUnlimited,
  nextPlan,
  type Plan,
} from "@/lib/plans";

const vehicleTypes = [
  { value: "car", label: "Carro", icon: Car },
  { value: "motorcycle", label: "Moto", icon: Bike },
  { value: "truck", label: "Caminhão", icon: Truck },
] as const;

const fuelOptions = [
  { value: "gasoline", label: "Gasolina" },
  { value: "ethanol", label: "Etanol" },
  { value: "diesel", label: "Diesel" },
] as const;

export default function NewVehiclePage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [type, setType] = useState("");
  const [fuelTypes, setFuelTypes] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [checkingLimit, setCheckingLimit] = useState(true);
  const [limitReached, setLimitReached] = useState(false);
  const [vehicleCount, setVehicleCount] = useState(0);
  const [plan, setPlan] = useState<Plan>("free");

  useEffect(() => {
    async function checkVehicleLimit() {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.push("/login");
        return;
      }

      const [countRes, profileRes] = await Promise.all([
        supabase
          .from("vehicles")
          .select("*", { count: "exact", head: true })
          .eq("user_id", user.id)
          .eq("is_active", true),
        supabase.from("profiles").select("plan").eq("id", user.id).single(),
      ]);

      const vehicleNum = countRes.count ?? 0;
      const userPlan: Plan = isPlan(profileRes.data?.plan)
        ? profileRes.data!.plan
        : "free";
      setVehicleCount(vehicleNum);
      setPlan(userPlan);

      const limit = PLANS[userPlan].vehicleLimit;
      if (!isUnlimited(limit) && vehicleNum >= limit) {
        setLimitReached(true);
      }
      setCheckingLimit(false);
    }
    checkVehicleLimit();
  }, [router]);

  const handleTypeChange = (newType: string) => {
    setType(newType);
    if (newType === "truck" && fuelTypes.length === 0) {
      setFuelTypes(["diesel"]);
    }
  };

  const toggleFuel = (fuel: string) => {
    setFuelTypes((prev) =>
      prev.includes(fuel) ? prev.filter((f) => f !== fuel) : [...prev, fuel]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!name.trim()) {
      setError("Informe o nome do veículo.");
      return;
    }
    if (!type) {
      setError("Selecione o tipo do veículo.");
      return;
    }
    if (fuelTypes.length === 0) {
      setError("Selecione ao menos um combustível.");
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

    // Double-check limit before insert
    const { count } = await supabase
      .from("vehicles")
      .select("*", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("is_active", true);

    const limit = PLANS[plan].vehicleLimit;
    if (!isUnlimited(limit) && count !== null && count >= limit) {
      setError(`Limite de veículos atingido no plano ${PLANS[plan].name}.`);
      setLoading(false);
      return;
    }

    const { error: insertError } = await supabase.from("vehicles").insert({
      user_id: user.id,
      name: name.trim(),
      type,
      fuel_types: fuelTypes,
    });

    if (insertError) {
      setError("Erro ao cadastrar veículo. Tente novamente.");
      setLoading(false);
      return;
    }

    toast.success("Veículo cadastrado com sucesso!");
    router.push("/dashboard");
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
        type="vehicle"
        backHref="/dashboard"
        usageCount={vehicleCount}
        usageLimit={PLANS[plan].vehicleLimit}
        currentPlan={plan}
        targetPlan={nextPlan(plan)}
      />
    );
  }

  return (
    <div className="max-w-[480px] mx-auto">
      <div className="mb-6">
        <Button
          variant="ghost"
          size="sm"
          render={<Link href="/dashboard" />}
          className="text-muted-foreground -ml-2 mb-2"
        >
          <ArrowLeft className="size-4 mr-1" />
          Voltar
        </Button>
        <h1 className="text-xl font-semibold">Cadastrar veículo</h1>
      </div>

      <div className="bg-card rounded-3xl border border-border p-5 shadow-sm">
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Vehicle name */}
          <div>
            <Label
              htmlFor="vehicle-name"
              className="text-xs font-medium text-muted-foreground mb-1.5"
            >
              Nome ou apelido
            </Label>
            <Input
              id="vehicle-name"
              placeholder="Ex: Fiat Argo 1.0, HD Sportster Iron 883"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="bg-zinc-50/50 border-zinc-200 text-sm rounded-xl px-4 py-3 h-auto focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary placeholder:text-zinc-300"
            />
          </div>

          {/* Vehicle type */}
          <div>
            <Label className="text-xs font-medium text-muted-foreground mb-2.5 block">
              Tipo do veículo
            </Label>
            <RadioGroup
              value={type}
              onValueChange={handleTypeChange}
              className="grid grid-cols-3 gap-3"
            >
              {vehicleTypes.map((vt) => {
                const Icon = vt.icon;
                const isSelected = type === vt.value;
                return (
                  <label
                    key={vt.value}
                    className={`flex flex-col items-center gap-2 rounded-xl border-2 p-4 cursor-pointer transition-colors ${
                      isSelected
                        ? "border-primary bg-primary/5"
                        : "border-zinc-200 hover:border-zinc-300"
                    }`}
                  >
                    <RadioGroupItem value={vt.value} className="sr-only" />
                    <Icon
                      className={`size-6 ${isSelected ? "text-primary" : "text-muted-foreground"}`}
                    />
                    <span
                      className={`text-sm font-medium ${isSelected ? "text-primary" : "text-foreground"}`}
                    >
                      {vt.label}
                    </span>
                  </label>
                );
              })}
            </RadioGroup>
          </div>

          {/* Fuel types */}
          <div>
            <Label className="text-xs font-medium text-muted-foreground mb-2.5 block">
              Combustíveis aceitos
            </Label>
            <div className="space-y-3">
              {fuelOptions.map((fuel) => (
                <label
                  key={fuel.value}
                  className="flex items-center gap-3 cursor-pointer"
                >
                  <Checkbox
                    checked={fuelTypes.includes(fuel.value)}
                    onCheckedChange={() => toggleFuel(fuel.value)}
                  />
                  <span className="text-sm">{fuel.label}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Error */}
          {error && <p className="text-sm text-destructive">{error}</p>}

          {/* Submit */}
          <Button
            type="submit"
            disabled={loading}
            className="w-full py-3 h-auto rounded-xl text-sm font-medium active:scale-[0.98] transition-all"
          >
            {loading ? "Cadastrando..." : "Cadastrar veículo"}
          </Button>
        </form>
      </div>
    </div>
  );
}
