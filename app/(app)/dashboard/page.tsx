"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Car, Bike, Wrench, Plus } from "lucide-react";

type Vehicle = {
  id: string;
  name: string;
  type: "car" | "motorcycle" | "other";
  fuel_types: string[];
  is_active: boolean;
  created_at: string;
};

const vehicleTypeIcon: Record<string, typeof Car> = {
  car: Car,
  motorcycle: Bike,
  other: Wrench,
};

const vehicleTypeLabel: Record<string, string> = {
  car: "Carro",
  motorcycle: "Moto",
  other: "Outro",
};

function fuelLabel(fuel: string): string {
  const labels: Record<string, string> = {
    gasoline: "Gasolina",
    ethanol: "Etanol",
    diesel: "Diesel",
  };
  return labels[fuel] || fuel;
}

export default function DashboardPage() {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchVehicles() {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;

      const { data } = await supabase
        .from("vehicles")
        .select("*")
        .eq("user_id", user.id)
        .eq("is_active", true)
        .order("created_at", { ascending: false });

      setVehicles(data || []);
      setLoading(false);
    }
    fetchVehicles();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="size-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  if (vehicles.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <div className="rounded-full bg-muted p-4 mb-4">
          <Car className="size-8 text-muted-foreground" />
        </div>
        <h2 className="text-lg font-semibold text-foreground mb-2">
          Nenhum veículo cadastrado
        </h2>
        <p className="text-sm text-muted-foreground mb-6 max-w-xs">
          Cadastre seu primeiro veículo para começar a registrar
          abastecimentos.
        </p>
        <Button render={<Link href="/vehicles/new" />}>
          <Plus className="size-4 mr-2" />
          Cadastrar veículo
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Seus veículos</h1>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {vehicles.map((vehicle) => {
          const Icon = vehicleTypeIcon[vehicle.type] || Wrench;
          return (
            <Card key={vehicle.id}>
              <CardContent>
                <div className="flex items-center gap-3">
                  <div className="rounded-lg bg-primary/10 p-2">
                    <Icon className="size-5 text-primary" />
                  </div>
                  <div>
                    <h3 className="font-medium">{vehicle.name}</h3>
                    <p className="text-xs text-muted-foreground">
                      {vehicleTypeLabel[vehicle.type]} ·{" "}
                      {vehicle.fuel_types.map(fuelLabel).join(", ")}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
