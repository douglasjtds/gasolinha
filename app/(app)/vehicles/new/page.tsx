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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Car, Bike, Truck, ArrowLeft } from "lucide-react";
import { UpsellScreen } from "@/components/upsell-screen";
import { LoadErrorState } from "@/components/load-error";
import { PLANS, isUnlimited, nextPlan, getEffectivePlan, type Plan } from "@/lib/plans";
import {
  SUBMIT_OFFLINE_MESSAGE,
  countOrThrow,
  dataOrThrow,
  isNetworkFailure,
  getCurrentUser,
} from "@/lib/supabase-result";
import { FUEL_DEFAULTS_BY_TYPE, isFuelDisallowed } from "@/lib/fuel-rules";
import { buildYearOptions } from "@/lib/vehicle-years";

const YEAR_OPTIONS = buildYearOptions();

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
  const [model, setModel] = useState("");
  const [brand, setBrand] = useState("");
  const [year, setYear] = useState<number | null>(null);
  const [nickname, setNickname] = useState("");
  const [color, setColor] = useState("");
  const [type, setType] = useState("");
  const [fuelTypes, setFuelTypes] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [checkingLimit, setCheckingLimit] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [limitReached, setLimitReached] = useState(false);
  const [vehicleCount, setVehicleCount] = useState(0);
  const [plan, setPlan] = useState<Plan>("free");

  useEffect(() => {
    let cancelled = false;

    async function checkVehicleLimit() {
      setLoadError(false);
      setCheckingLimit(true);

      try {
        const supabase = createClient();
        const user = await getCurrentUser(supabase);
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
          supabase.from("profiles").select("plan, plan_expires_at").eq("id", user.id).single(),
        ]);

        // Perfil que falha não pode virar "free": um assinante com 1 veículo
        // veria a tela de limite atingido.
        const vehicleNum = countOrThrow(countRes);
        const profile = dataOrThrow(profileRes);
        if (cancelled) return;

        const userPlan: Plan = getEffectivePlan(profile.plan, profile.plan_expires_at);
        setVehicleCount(vehicleNum);
        setPlan(userPlan);

        const limit = PLANS[userPlan].vehicleLimit;
        setLimitReached(!isUnlimited(limit) && vehicleNum >= limit);
        setCheckingLimit(false);
      } catch {
        if (cancelled) return;
        setLoadError(true);
        setCheckingLimit(false);
      }
    }

    checkVehicleLimit();
    return () => {
      cancelled = true;
    };
  }, [router, attempt]);

  const handleTypeChange = (newType: string) => {
    setType(newType);
    setFuelTypes(FUEL_DEFAULTS_BY_TYPE[newType] ?? []);
  };

  const toggleFuel = (fuel: string) => {
    if (isFuelDisallowed(type, fuel)) return;
    setFuelTypes((prev) =>
      prev.includes(fuel) ? prev.filter((f) => f !== fuel) : [...prev, fuel]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!model.trim()) {
      setError("Informe o modelo do veículo.");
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
    let user;
    let count: number;
    try {
      user = await getCurrentUser(supabase);
      if (!user) {
        router.push("/login");
        return;
      }

      // Double-check limit before insert
      count = countOrThrow(
        await supabase
          .from("vehicles")
          .select("*", { count: "exact", head: true })
          .eq("user_id", user.id)
          .eq("is_active", true)
      );
    } catch {
      // Queda de rede no envio: fica na tela, com tudo o que foi digitado.
      setError(SUBMIT_OFFLINE_MESSAGE);
      setLoading(false);
      return;
    }

    const limit = PLANS[plan].vehicleLimit;
    if (!isUnlimited(limit) && count >= limit) {
      setError(`Limite de veículos atingido no plano ${PLANS[plan].name}.`);
      setLoading(false);
      return;
    }

    const insertRes = await supabase.from("vehicles").insert({
      user_id: user.id,
      model: model.trim(),
      brand: brand.trim() || null,
      year,
      nickname: nickname.trim() || null,
      color: color.trim() || null,
      type,
      fuel_types: fuelTypes,
    });

    if (insertRes.error) {
      setError(
        isNetworkFailure(insertRes)
          ? SUBMIT_OFFLINE_MESSAGE
          : "Erro ao cadastrar veículo. Tente novamente."
      );
      setLoading(false);
      return;
    }

    toast.success("Veículo cadastrado com sucesso!");
    router.push("/dashboard");
  };

  if (loadError) {
    return <LoadErrorState onRetry={() => setAttempt((a) => a + 1)} />;
  }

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
          {/* Brand */}
          <div>
            <Label
              htmlFor="vehicle-brand"
              className="text-xs font-medium text-muted-foreground mb-1.5"
            >
              Marca{" "}
              <span className="text-muted-foreground/60">(opcional)</span>
            </Label>
            <Input
              id="vehicle-brand"
              placeholder="Ex: Fiat, Harley-Davidson"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              className="bg-zinc-50/50 border-zinc-200 text-sm rounded-xl px-4 py-3 h-auto focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary placeholder:text-zinc-300"
            />
          </div>

          {/* Model */}
          <div>
            <Label
              htmlFor="vehicle-model"
              className="text-xs font-medium text-muted-foreground mb-1.5"
            >
              Modelo
            </Label>
            <Input
              id="vehicle-model"
              placeholder="Ex: Argo 1.0, Sportster Iron 883"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="bg-zinc-50/50 border-zinc-200 text-sm rounded-xl px-4 py-3 h-auto focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary placeholder:text-zinc-300"
            />
          </div>

          {/* Year */}
          <div>
            <Label
              htmlFor="vehicle-year"
              className="text-xs font-medium text-muted-foreground mb-1.5"
            >
              Ano{" "}
              <span className="text-muted-foreground/60">(opcional)</span>
            </Label>
            <Select
              value={year !== null ? String(year) : ""}
              onValueChange={(val: string | null) =>
                setYear(val ? parseInt(val, 10) : null)
              }
            >
              <SelectTrigger
                id="vehicle-year"
                className="w-full bg-zinc-50/50 border-zinc-200 text-sm rounded-xl px-4 py-3 h-auto focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary"
              >
                <SelectValue placeholder="Selecione o ano" />
              </SelectTrigger>
              <SelectContent>
                {YEAR_OPTIONS.map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Nickname */}
          <div>
            <Label
              htmlFor="vehicle-nickname"
              className="text-xs font-medium text-muted-foreground mb-1.5"
            >
              Apelido{" "}
              <span className="text-muted-foreground/60">(opcional)</span>
            </Label>
            <Input
              id="vehicle-nickname"
              placeholder="Ex: Foguete, Monstrinha"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              className="bg-zinc-50/50 border-zinc-200 text-sm rounded-xl px-4 py-3 h-auto focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary placeholder:text-zinc-300"
            />
          </div>

          {/* Color */}
          <div>
            <Label
              htmlFor="vehicle-color"
              className="text-xs font-medium text-muted-foreground mb-1.5"
            >
              Cor{" "}
              <span className="text-muted-foreground/60">(opcional)</span>
            </Label>
            <Input
              id="vehicle-color"
              placeholder="Ex: Prata, Vermelho"
              value={color}
              onChange={(e) => setColor(e.target.value)}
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
                    data-testid={`vehicle-type-${vt.value}`}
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
              {fuelOptions.map((fuel) => {
                const disabled = isFuelDisallowed(type, fuel.value);
                return (
                  <label
                    key={fuel.value}
                    data-testid={`fuel-${fuel.value}`}
                    className={`flex items-center gap-3 ${
                      disabled
                        ? "opacity-40 cursor-not-allowed"
                        : "cursor-pointer"
                    }`}
                  >
                    <Checkbox
                      checked={fuelTypes.includes(fuel.value)}
                      onCheckedChange={() => toggleFuel(fuel.value)}
                      disabled={disabled}
                    />
                    <span className="text-sm">{fuel.label}</span>
                  </label>
                );
              })}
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
