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
import { clearCache } from "@/lib/offline-cache";
import { toast } from "sonner";
import { Car, Bike, Truck, ArrowLeft } from "lucide-react";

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

export default function EditVehiclePage() {
  const params = useParams();
  const router = useRouter();
  const vehicleId = params.id as string;

  const [name, setName] = useState("");
  const [type, setType] = useState("");
  const [fuelTypes, setFuelTypes] = useState<string[]>([]);
  const [usedFuelTypes, setUsedFuelTypes] = useState<Set<string>>(new Set());
  const [pageLoading, setPageLoading] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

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

      if (!vehicleRes.data) {
        router.replace("/dashboard");
        return;
      }

      setName(vehicleRes.data.name);
      setType(vehicleRes.data.type);
      setFuelTypes(vehicleRes.data.fuel_types);
      setUsedFuelTypes(
        new Set((refuelsRes.data ?? []).map((r) => r.fuel_type))
      );
      setPageLoading(false);
    }
    fetchData();
  }, [vehicleId, router]);

  const toggleFuel = (fuel: string) => {
    // Prevent removing a fuel that is already used by existing refuels
    if (fuelTypes.includes(fuel) && usedFuelTypes.has(fuel)) return;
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

    const { error: updateError } = await supabase
      .from("vehicles")
      .update({
        name: name.trim(),
        type,
        fuel_types: fuelTypes,
      })
      .eq("id", vehicleId)
      .eq("user_id", user.id);

    if (updateError) {
      setError("Erro ao atualizar veículo. Tente novamente.");
      setLoading(false);
      return;
    }

    // Invalidate caches so dashboard and detail page show fresh data
    clearCache("gasolinha:cache:");

    toast.success("Veículo atualizado!");
    router.push(`/vehicles/${vehicleId}`);
  };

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
              onValueChange={setType}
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
              {fuelOptions.map((fuel) => {
                const isChecked = fuelTypes.includes(fuel.value);
                const isLocked = isChecked && usedFuelTypes.has(fuel.value);
                return (
                  <div key={fuel.value}>
                    <label
                      className={`flex items-center gap-3 ${
                        isLocked ? "cursor-not-allowed" : "cursor-pointer"
                      }`}
                    >
                      <Checkbox
                        checked={isChecked}
                        disabled={isLocked}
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
                        Não é possível remover — já existem abastecimentos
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
