"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { InstallPromptBanner } from "@/components/install-prompt-banner";
import { PlanStatusCard } from "@/components/plan-status-card";
import { RenewalBanner } from "@/components/renewal-banner";
import { readCache, writeCache } from "@/lib/offline-cache";
import { warmOfflineRoutes } from "@/lib/offline-routes";
import { PLANS, getEffectivePlan, type Plan } from "@/lib/plans";
import {
  getAvgConsumption,
  getAvgMonthlySpending,
} from "@/lib/refuel-calculations";
import { ownRecords } from "@/lib/vehicle-transfer";
import { fuelLabel } from "@/lib/fuel-rules";
import { AvgConsumption } from "@/components/avg-consumption";
import { GnvNoticeBanner } from "@/components/gnv-notice-banner";
import { OfflineNoticeBanner } from "@/components/offline-notice-banner";
import { OnboardingTutorial } from "@/components/onboarding-tutorial";
import { InfoPopover } from "@/components/info-popover";
import { LoadErrorState } from "@/components/load-error";
import {
  SwipeableRow,
  type SwipeableRowHandle,
} from "@/components/swipeable-row";
import { dataOrThrow, getCurrentUserOrOffline } from "@/lib/supabase-result";
import { planCacheKey, readCachedPlan } from "@/lib/offline-snapshot";
import { usePendingRefuels } from "@/lib/refuel-outbox";
import { mergeForDisplay, type PendingRefuel } from "@/lib/refuel-sync";
import {
  dismissTutorial,
  getVisibleClips,
  isTutorialDismissed,
  type VisibleClip,
} from "@/lib/tutorial";
import {
  Car,
  Bike,
  Truck,
  Plus,
  Fuel,
  ChevronRight,
  Gauge,
  AlertTriangle,
} from "lucide-react";

type Refuel = {
  id: string;
  odometer: number;
  liters: number;
  total_cost: number;
  fuel_type: string;
  km_per_liter: number | null;
  date: string;
  created_at: string;
  inherited_from_transfer_id?: string | null;
};

type Vehicle = {
  id: string;
  model: string;
  brand: string | null;
  year: number | null;
  nickname: string | null;
  color: string | null;
  type: "car" | "motorcycle" | "truck";
  fuel_types: string[];
  is_active: boolean;
  created_at: string;
  refuels: Refuel[];
};

const vehicleTypeIcon: Record<string, typeof Car> = {
  car: Car,
  motorcycle: Bike,
  truck: Truck,
};

const vehicleTypeLabel: Record<string, string> = {
  car: "Carro",
  motorcycle: "Moto",
  truck: "Caminhão",
};

// Pendentes entram na média e no "último"; rejeitados nunca serão gravados.
function getVehicleStats(
  serverRefuels: Refuel[],
  pending: PendingRefuel[],
  vehicleId: string
) {
  const refuels = mergeForDisplay(serverRefuels, pending, vehicleId).filter(
    (r) => r.pendingStatus !== "rejected"
  );
  if (refuels.length === 0) return null;

  const sorted = [...refuels].sort(
    (a, b) =>
      new Date(b.date).getTime() - new Date(a.date).getTime() ||
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
  const lastRefuel = sorted[0];

  const avgConsumption = getAvgConsumption(refuels);

  const { value: avgMonthlySpending, monthsCount } =
    getAvgMonthlySpending(ownRecords(refuels));

  return { lastRefuel, avgConsumption, avgMonthlySpending, monthsCount };
}

export default function DashboardPage() {
  const router = useRouter();
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [plan, setPlan] = useState<Plan>("free");
  // Offline sem plano em cache: não dá para afirmar limites nem upsell.
  const [planUnknown, setPlanUnknown] = useState(false);
  // Dono da fila local de abastecimentos.
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>("");
  const [openRowId, setOpenRowId] = useState<string | null>(null);
  const rowRefs = useRef<Map<string, SwipeableRowHandle>>(new Map());
  // A última carga ficou no cache (identidade offline ou consultas que
  // falharam): quando a rede voltar, vale buscar de novo.
  const lastLoadFromCache = useRef(false);
  const [tutorialClips, setTutorialClips] = useState<VisibleClip[]>([]);
  const [tutorialOpen, setTutorialOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;

    // Só depois do fetch fresco, nunca do cache: os clipes saem dos dados.
    // Qualquer falha aqui só deixa de abrir o tutorial — sem toast, e sem
    // derrubar o dashboard que já carregou.
    async function openTutorialIfNeeded(
      supabase: ReturnType<typeof createClient>,
      uid: string,
      fresh: Vehicle[],
      effectivePlan: Plan
    ) {
      try {
        if (isTutorialDismissed(uid)) return;
        const { count, error } = await supabase
          .from("maintenances")
          .select("id", { count: "exact", head: true })
          .eq("user_id", uid);
        if (cancelled || error || count === null) return;

        const clips = getVisibleClips({
          vehicleCount: fresh.length,
          refuelCount: fresh.reduce((sum, v) => sum + v.refuels.length, 0),
          maintenanceCount: count,
          plan: effectivePlan,
          mode: "auto",
        });
        if (clips.length === 0) {
          // Nada a mostrar: dispensa para não repetir a contagem a cada montagem.
          dismissTutorial(uid);
          return;
        }

        // Marca já ao abrir, não só ao fechar: recarregar ou sair do app com o
        // painel aberto também conta como ter visto (decisão do plano).
        dismissTutorial(uid);
        setTutorialClips(clips);
        setTutorialOpen(true);
      } catch {
        // tutorial é opcional
      }
    }

    async function fetchData() {
      setLoadError(false);
      let showingCache = false;

      try {
        const supabase = createClient();
        // Antes era `if (!user) return;` sem limpar o loading: qualquer falha
        // no getUser deixava o dashboard no spinner para sempre.
        const user = await getCurrentUserOrOffline(supabase);
        if (!user) {
          router.push("/login");
          return;
        }
        if (!cancelled) setUserId(user.id);

        const cacheKey = `gasolinha:cache:dashboard:${user.id}`;
        const cached = readCache<Vehicle[]>(cacheKey);
        if (cached) {
          setVehicles(cached.data);
          setLoading(false);
          showingCache = true;
          // Com o cache na tela, o plano também vem do cache — online ou não:
          // se as consultas abaixo falharem, o assinante não vê o plano free.
          // Sem plano em cache, não afirma limite nenhum. A carga online sobrescreve.
          const cachedPlan = readCachedPlan(user.id);
          if (cachedPlan) {
            setPlan(getEffectivePlan(cachedPlan.plan, cachedPlan.plan_expires_at));
            setPlanUnknown(false);
          } else {
            setPlanUnknown(true);
          }
        } else {
          setLoading(true);
        }

        // Sem rede não há o que buscar: fica o cache (ou o erro com retry).
        if (user.offline) {
          lastLoadFromCache.current = true;
          if (!cached) throw new Error("offline sem cache");
          return;
        }

        const [vehiclesRes, profileRes] = await Promise.all([
          supabase
            .from("vehicles")
            .select("*, refuels(*)")
            .eq("user_id", user.id)
            .eq("is_active", true)
            .order("created_at", { ascending: false }),
          supabase.from("profiles").select("plan, plan_expires_at").eq("id", user.id).single(),
        ]);

        // Sem cache, uma falha aqui mostrava "Nenhum veículo cadastrado" para
        // quem tem veículos; e o perfil que falhava virava plano free.
        const fresh = dataOrThrow(vehiclesRes) as Vehicle[];
        const profile = dataOrThrow(profileRes);
        if (cancelled) return;

        const effectivePlan = getEffectivePlan(
          profile.plan,
          profile.plan_expires_at
        );
        setVehicles(fresh);
        writeCache(cacheKey, fresh);
        // Só depois de uma carga online bem-sucedida: deixa as telas de cada
        // veículo prontas para abrir a frio sem sinal (ver public/sw.js).
        warmOfflineRoutes(fresh.map((v) => v.id));
        setPlan(effectivePlan);
        setPlanUnknown(false);
        // Valores crus: o vencimento é reavaliado offline.
        writeCache(planCacheKey(user.id), {
          plan: profile.plan,
          plan_expires_at: profile.plan_expires_at,
        });
        lastLoadFromCache.current = false;
        setLoading(false);
        void openTutorialIfNeeded(supabase, user.id, fresh, effectivePlan);
      } catch {
        if (cancelled) return;
        if (showingCache) lastLoadFromCache.current = true;
        // Com o cache já na tela, ele fica; sem cache, erro com retry.
        if (!showingCache) setLoadError(true);
        setLoading(false);
      }
    }

    fetchData();
    return () => {
      cancelled = true;
    };
  }, [router, attempt]);

  // A rede voltou (ou o app voltou ao primeiro plano) depois de uma carga
  // feita do cache: busca de novo. Sem isso a tela só se atualizava quando a
  // fila diminuía.
  useEffect(() => {
    const refetch = () => {
      if (lastLoadFromCache.current) setAttempt((a) => a + 1);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") refetch();
    };
    window.addEventListener("online", refetch);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("online", refetch);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  // Item que saiu da fila foi enviado (ou descartado): busca os veículos de novo.
  // Sem checar a conexão aqui: a identidade desta tela pode ter sido lida offline
  // e a rede voltou depois; offline o fetch só mantém o cache.
  const pending = usePendingRefuels(userId);
  const pendingCount = pending.length;
  const prevPendingCount = useRef(pendingCount);
  useEffect(() => {
    if (pendingCount < prevPendingCount.current) {
      setAttempt((a) => a + 1);
    }
    prevPendingCount.current = pendingCount;
  }, [pendingCount]);

  if (loadError) {
    return <LoadErrorState onRetry={() => setAttempt((a) => a + 1)} />;
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="size-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  const tutorial = (
    <OnboardingTutorial
      open={tutorialOpen}
      clips={tutorialClips}
      isReturningUser={vehicles.length > 0}
      onClose={() => {
        if (userId) dismissTutorial(userId);
        setTutorialOpen(false);
      }}
    />
  );

  if (vehicles.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        {tutorial}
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

  const canAddVehicle =
    !planUnknown && vehicles.length < PLANS[plan].vehicleLimit;
  const needsVehiclePicker = vehicles.length > 1;

  const handleNewRefuelClick = () => {
    if (needsVehiclePicker) {
      setSelectedVehicleId(vehicles[0].id);
      setPickerOpen(true);
    }
  };

  const confirmWithVehicle = (vehicleId: string) => {
    if (!vehicleId) return;
    setPickerOpen(false);
    router.push(`/vehicles/${vehicleId}/refuel/new`);
  };

  const handlePickerContinue = () => confirmWithVehicle(selectedVehicleId);

  const handleOpenRow = (id: string) => {
    // Só um card aberto por vez
    if (openRowId && openRowId !== id) {
      rowRefs.current.get(openRowId)?.close();
    }
    setOpenRowId(id);
  };

  return (
    <div className="space-y-6">
      {tutorial}

      <InstallPromptBanner vehicleCount={vehicles.length} />

      <OfflineNoticeBanner vehicleCount={vehicles.length} />

      <GnvNoticeBanner vehicles={vehicles} />

      <RenewalBanner />

      {!planUnknown && (
        <PlanStatusCard plan={plan} vehicleCount={vehicles.length} />
      )}

      <div className="space-y-3">
        <h1 className="text-xl font-semibold">Seus veículos</h1>
        <div className="flex flex-wrap items-center gap-2">
          {canAddVehicle && (
            <Button
              variant="outline"
              size="sm"
              className="flex-1 min-w-0 sm:flex-none"
              render={<Link href="/vehicles/new" />}
            >
              <Plus className="size-4 mr-1" />
              Novo veículo
            </Button>
          )}
          {needsVehiclePicker ? (
            <Button
              variant="secondary"
              size="sm"
              className="flex-1 min-w-0 sm:flex-none"
              onClick={handleNewRefuelClick}
            >
              <Plus className="size-4 mr-1" />
              Novo abastecimento
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              className="flex-1 min-w-0 sm:flex-none"
              render={<Link href={`/vehicles/${vehicles[0].id}/refuel/new`} />}
            >
              <Plus className="size-4 mr-1" />
              Novo abastecimento
            </Button>
          )}
        </div>
      </div>

      {/* Dica e grid no mesmo bloco: margem negativa entre irmãos do space-y-6
          puxava o card por cima da dica (no Tailwind 4 o space-y põe margem
          no fim do item, não no início do próximo). */}
      <div className="space-y-2">
        <p className="text-[11px] text-muted-foreground sm:hidden">
          Arraste o veículo ← para abastecer
        </p>

        <div className="grid gap-4 sm:grid-cols-2">
          {vehicles.map((vehicle) => {
            const Icon = vehicleTypeIcon[vehicle.type] || Car;
            const stats = getVehicleStats(vehicle.refuels, pending, vehicle.id);
            const hasRejected = pending.some(
              (p) => p.vehicle_id === vehicle.id && p.status === "rejected"
            );
            return (
              <SwipeableRow
                key={vehicle.id}
                ref={(handle) => {
                  if (handle) rowRefs.current.set(vehicle.id, handle);
                  else rowRefs.current.delete(vehicle.id);
                }}
                actionsWidth={96}
                onOpen={() => handleOpenRow(vehicle.id)}
                onClose={() =>
                  setOpenRowId((prev) => (prev === vehicle.id ? null : prev))
                }
                actions={
                  <Link
                    href={`/vehicles/${vehicle.id}/refuel/new`}
                    className="flex flex-1 flex-col items-center justify-center gap-1 bg-secondary text-secondary-foreground"
                  >
                    <Fuel className="size-5" />
                    <span className="text-xs font-medium">Abastecer</span>
                  </Link>
                }
              >
                <Link
                  href={`/vehicles/${vehicle.id}`}
                  onClick={(e) => {
                    // Com algum card aberto, o toque só fecha o aberto — não
                    // navega, mesmo que o toque seja em outro card
                    if (openRowId) {
                      e.preventDefault();
                      rowRefs.current.get(openRowId)?.close();
                    }
                  }}
                >
                  <Card className="ring-inset transition-colors hover:bg-muted/50 cursor-pointer">
                    <CardContent>
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-3">
                          <div className="rounded-lg bg-secondary/10 p-2">
                            <Icon className="size-5 text-secondary" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="font-medium truncate">{vehicle.model}</h3>
                            {vehicle.nickname && (
                              <p className="text-xs text-muted-foreground truncate">
                                {vehicle.nickname}
                              </p>
                            )}
                            <p className="text-xs text-muted-foreground">
                              {vehicleTypeLabel[vehicle.type]} ·{" "}
                              {vehicle.fuel_types.map(fuelLabel).join(", ")}
                            </p>
                            {hasRejected && (
                              <Badge variant="destructive" className="mt-1.5">
                                <AlertTriangle data-icon="inline-start" />
                                Não sincronizado
                              </Badge>
                            )}
                          </div>
                        </div>
                        <ChevronRight className="size-4 text-muted-foreground mt-1 shrink-0" />
                      </div>

                      {stats ? (
                        <div className="mt-4 grid grid-cols-3 gap-3">
                          <div className="rounded-lg bg-muted/50 p-2.5 text-center">
                            <div className="flex items-center justify-center gap-1 mb-1">
                              <Gauge className="size-3 text-secondary" />
                            </div>
                            <AvgConsumption
                              {...stats.avgConsumption}
                              valueClassName="text-sm font-semibold tabular-nums"
                              labelClassName="text-[10px] text-muted-foreground"
                            />
                          </div>
                          <div className="rounded-lg bg-muted/50 p-2.5 text-center">
                            <div className="flex items-center justify-center gap-1 mb-1">
                              <Fuel className="size-3 text-muted-foreground" />
                            </div>
                            <p className="text-sm font-semibold tabular-nums">
                              {stats.lastRefuel.date.split("-").reverse().slice(0, 2).join("/")}
                            </p>
                            <p className="text-[10px] text-muted-foreground">
                              último
                            </p>
                          </div>
                          <div className="rounded-lg bg-muted/50 p-2.5 text-center">
                            <div className="flex items-center justify-center gap-1 mb-1">
                              <span className="text-[10px] text-muted-foreground font-medium">R$</span>
                            </div>
                            <p className="text-sm font-semibold tabular-nums">
                              {stats.avgMonthlySpending > 0
                                ? stats.avgMonthlySpending.toLocaleString("pt-BR", {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  })
                                : "—"}
                            </p>
                            <p
                              className="text-[10px] text-muted-foreground inline-flex items-center gap-0.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              média/mês
                              <InfoPopover>
                                Média sobre {stats.monthsCount}{" "}
                                {stats.monthsCount === 1 ? "mês" : "meses"} com
                                abastecimento registrado.
                              </InfoPopover>
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-4 rounded-lg bg-muted/50 p-3 text-center">
                          <p className="text-xs text-muted-foreground">
                            Nenhum abastecimento registrado
                          </p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </Link>
              </SwipeableRow>
            );
          })}
        </div>
      </div>

      <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Qual veículo?</DialogTitle>
            <DialogDescription>
              Escolha o veículo para registrar o abastecimento.
            </DialogDescription>
          </DialogHeader>
          <RadioGroup
            value={selectedVehicleId}
            onValueChange={setSelectedVehicleId}
            className="gap-2"
          >
            {vehicles.map((vehicle) => {
              const Icon = vehicleTypeIcon[vehicle.type] || Car;
              const isSelected = selectedVehicleId === vehicle.id;
              return (
                <label
                  key={vehicle.id}
                  onDoubleClick={() => confirmWithVehicle(vehicle.id)}
                  className={`flex items-center gap-3 rounded-xl border-2 p-3 cursor-pointer transition-colors select-none ${
                    isSelected
                      ? "border-primary bg-primary/5"
                      : "border-zinc-200 hover:border-zinc-300"
                  }`}
                >
                  <RadioGroupItem value={vehicle.id} className="sr-only" />
                  <div className="rounded-lg bg-secondary/10 p-2">
                    <Icon className="size-5 text-secondary" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium truncate">{vehicle.model}</p>
                    {vehicle.nickname && (
                      <p className="text-xs text-muted-foreground truncate">
                        {vehicle.nickname}
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground truncate">
                      {vehicleTypeLabel[vehicle.type]} ·{" "}
                      {vehicle.fuel_types.map(fuelLabel).join(", ")}
                    </p>
                  </div>
                </label>
              );
            })}
          </RadioGroup>
          <DialogFooter>
            <Button
              variant="secondary"
              onClick={handlePickerContinue}
              disabled={!selectedVehicleId}
            >
              Continuar
            </Button>
            <Button variant="outline" onClick={() => setPickerOpen(false)}>
              Cancelar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
