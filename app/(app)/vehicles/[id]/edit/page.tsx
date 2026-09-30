"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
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
import { clearCache } from "@/lib/offline-cache";
import { toast } from "sonner";
import { Car, Bike, Truck, ArrowLeft } from "lucide-react";
import { FUEL_OPTIONS, isFuelDisallowed } from "@/lib/fuel-rules";
import { markGnvNoticeDone } from "@/components/gnv-notice-banner";
import { buildYearOptions } from "@/lib/vehicle-years";
import { LoadErrorState } from "@/components/load-error";
import {
  SUBMIT_OFFLINE_MESSAGE,
  dataOrThrow,
  isNetworkFailure,
  maybeOrThrow,
  getCurrentUser,
} from "@/lib/supabase-result";

const YEAR_OPTIONS = buildYearOptions();

const vehicleTypes = [
  { value: "car", label: "Carro", icon: Car },
  { value: "motorcycle", label: "Moto", icon: Bike },
  { value: "truck", label: "Caminhão", icon: Truck },
] as const;

export default function EditVehiclePage() {
  const params = useParams();
  const router = useRouter();
  const vehicleId = params.id as string;

  const [model, setModel] = useState("");
  const [brand, setBrand] = useState("");
  const [year, setYear] = useState<number | null>(null);
  const [nickname, setNickname] = useState("");
  const [color, setColor] = useState("");
  const [type, setType] = useState("");
  const [fuelTypes, setFuelTypes] = useState<string[]>([]);
  const [usedFuelTypes, setUsedFuelTypes] = useState<Set<string>>(new Set());
  const [pageLoading, setPageLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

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

        const [vehicleRes, refuelsRes] = await Promise.all([
          supabase
            .from("vehicles")
            .select("*")
            .eq("id", vehicleId)
            .eq("user_id", user.id)
            .eq("is_active", true)
            .single(),
          supabase
            .from("refuels")
            .select("fuel_type")
            .eq("vehicle_id", vehicleId)
            .eq("user_id", user.id),
        ]);

        // Só PGRST116 é "não existe"; queda de rede vira LoadError.
        const vehicle = maybeOrThrow(vehicleRes);
        if (!vehicle) {
          router.replace("/dashboard");
          return;
        }

        // Obrigatório: sem os combustíveis em uso, a trava que impede remover
        // um combustível já usado em abastecimentos some em silêncio.
        const refuels = dataOrThrow(refuelsRes);
        if (cancelled) return;

        setModel(vehicle.model);
        setBrand(vehicle.brand ?? "");
        setYear(vehicle.year ?? null);
        setNickname(vehicle.nickname ?? "");
        setColor(vehicle.color ?? "");
        setType(vehicle.type);
        setFuelTypes(vehicle.fuel_types);
        setUsedFuelTypes(new Set(refuels.map((r) => r.fuel_type)));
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
  }, [vehicleId, router, attempt]);

  const handleTypeChange = (newType: string) => {
    setType(newType);
    setFuelTypes((prev) =>
      prev.filter(
        (fuel) => !isFuelDisallowed(newType, fuel) || usedFuelTypes.has(fuel)
      )
    );
  };

  const toggleFuel = (fuel: string) => {
    // Prevent removing a fuel that is already used by existing refuels
    if (fuelTypes.includes(fuel) && usedFuelTypes.has(fuel)) return;
    // Prevent adding a fuel that is disallowed for the current type
    if (!fuelTypes.includes(fuel) && isFuelDisallowed(type, fuel)) return;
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

    const updateRes = await supabase
      .from("vehicles")
      .update({
        model: model.trim(),
        brand: brand.trim() || null,
        year,
        nickname: nickname.trim() || null,
        color: color.trim() || null,
        type,
        fuel_types: fuelTypes,
      })
      .eq("id", vehicleId)
      .eq("user_id", user.id);

    if (updateRes.error) {
      setError(
        isNetworkFailure(updateRes)
          ? SUBMIT_OFFLINE_MESSAGE
          : "Erro ao atualizar veículo. Tente novamente."
      );
      setLoading(false);
      return;
    }

    // Invalidate caches so dashboard and detail page show fresh data
    clearCache("gasolinha:cache:");
    // Editar qualquer veículo encerra o aviso de novidade do GNV.
    markGnvNoticeDone();

    toast.success("Veículo atualizado!");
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
        <h1 className="text-xl font-semibold">Editar veículo</h1>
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
              {FUEL_OPTIONS.map((fuel) => {
                const isChecked = fuelTypes.includes(fuel.value);
                const isLocked = isChecked && usedFuelTypes.has(fuel.value);
                const isDisallowed =
                  !isChecked && isFuelDisallowed(type, fuel.value);
                const isDisabled = isLocked || isDisallowed;
                return (
                  <div key={fuel.value}>
                    <label
                      data-testid={`fuel-${fuel.value}`}
                      className={`flex items-center gap-3 ${
                        isDisabled ? "cursor-not-allowed" : "cursor-pointer"
                      } ${isDisallowed ? "opacity-40" : ""}`}
                    >
                      <Checkbox
                        checked={isChecked}
                        disabled={isDisabled}
                        onCheckedChange={() => toggleFuel(fuel.value)}
                      />
                      <span
                        className={`text-sm ${isLocked ? "text-muted-foreground" : ""}`}
                      >
                        {fuel.label}
                      </span>
                    </label>
                    {isLocked && (
                      <p className="text-[11px] text-muted-foreground mt-1 ml-7">
                        Não é possível remover, já existem abastecimentos
                        deste tipo.
                      </p>
                    )}
                  </div>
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
            {loading ? "Salvando..." : "Salvar alterações"}
          </Button>
        </form>
      </div>
    </div>
  );
}
