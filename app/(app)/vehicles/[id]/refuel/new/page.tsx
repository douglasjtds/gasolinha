"use client";

import { useState, useEffect, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DecimalInput } from "@/components/decimal-input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { toast } from "sonner";
import { ArrowLeft } from "lucide-react";
import { UpsellScreen } from "@/components/upsell-screen";
import { LoadErrorState } from "@/components/load-error";
import { PLANS, isUnlimited, nextPlan, getEffectivePlan, type Plan } from "@/lib/plans";
import {
  LoadError,
  SUBMIT_OFFLINE_MESSAGE,
  countOrThrow,
  dataOrThrow,
  isNetworkFailure,
  maybeOrThrow,
  getCurrentUserOrOffline,
} from "@/lib/supabase-result";
import { readCachedPlan, readVehicleSnapshot } from "@/lib/offline-snapshot";
import { addPending, listPending } from "@/lib/refuel-outbox";
import { syncOutbox } from "@/lib/refuel-sync-runner";
import {
  OFFLINE_SAVED_MESSAGE,
  SYNC_OK_TOAST_ID,
  SYNC_REJECTED_TOAST_ID,
  markOfflineSavedToast,
  rejectedMessage,
} from "@/lib/refuel-messages";
import {
  latestKnownOdometer,
  offlineLimitReached,
  type PendingRefuel,
} from "@/lib/refuel-sync";
import { getBrasiliaToday } from "@/lib/date";
import { formatBRL } from "@/lib/currency";
import { fuelLabel, fuelUnit, isGasFuel } from "@/lib/fuel-rules";

type Vehicle = {
  id: string;
  model: string;
  nickname: string | null;
  type: string;
  fuel_types: string[];
};

type PreviousRefuel = {
  odometer: number;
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
// Teto da contagem e do insert no envio. Sinal fraco deixa a requisição
// pendurada; o abort volta como { status: 0 } (isNetworkFailure) e o item vai
// para a fila com o MESMO id — se o insert chegou ao servidor mesmo assim, o
// sync o deduplica (23505).
const SUBMIT_QUERY_TIMEOUT_MS = 8000;

export default function NewRefuelPage() {
  const params = useParams();
  const router = useRouter();
  const vehicleId = params.id as string;

  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  const [previousRefuel, setPreviousRefuel] = useState<PreviousRefuel | null>(null);
  const [refuelCount, setRefuelCount] = useState(0);
  const [checkingLimit, setCheckingLimit] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [limitReached, setLimitReached] = useState(false);
  const [plan, setPlan] = useState<Plan>("free");
  // Falso quando o formulário abriu sem rede e sem plano em cache: `plan` é só
  // um valor de enchimento, e o limite fica a cargo do servidor.
  const [planKnown, setPlanKnown] = useState(true);

  const [odometer, setOdometer] = useState("");
  const [partialOdometer, setPartialOdometer] = useState("");
  const [odometerMode, setOdometerMode] = useState<OdometerMode>("total");
  const [liters, setLiters] = useState("");
  const [totalCost, setTotalCost] = useState("");
  const [fuelType, setFuelType] = useState("");
  const today = getBrasiliaToday();
  const [date, setDate] = useState(today);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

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
    // Ignore vertical-dominant gestures (page scroll)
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
      setCheckingLimit(true);

      // Pendentes deste veículo; falha ao ler a fila não derruba o formulário.
      const readPending = async (userId: string) =>
        (await listPending(userId).catch(() => [] as PendingRefuel[])).filter(
          (p) => p.vehicle_id === vehicleId
        );

      const applyLoaded = (
        vehicleData: Vehicle,
        lastOdometer: number | null,
        count: number,
        userPlan: Plan,
        reached: boolean,
        known: boolean
      ) => {
        setVehicle(vehicleData);

        if (lastOdometer !== null) {
          setPreviousRefuel({ odometer: lastOdometer });
          // Apply saved mode preference only when partial mode is meaningful
          if (typeof window !== "undefined") {
            const savedMode = window.localStorage.getItem(ODOMETER_MODE_KEY);
            if (savedMode === "partial" || savedMode === "total") {
              setOdometerMode(savedMode);
            }
          }
        }

        setRefuelCount(count);
        setPlan(userPlan);
        setPlanKnown(known);
        setLimitReached(reached);

        // Pre-select fuel type if vehicle only accepts one
        if (vehicleData.fuel_types.length === 1) {
          setFuelType(vehicleData.fuel_types[0]);
        }

        setCheckingLimit(false);
      };

      // Sem rede: monta o formulário a partir do cache. Devolve false se não
      // há snapshot do veículo (aí vale o LoadErrorState).
      const loadFromLocal = async (userId: string): Promise<boolean> => {
        const snapshot = readVehicleSnapshot(userId, vehicleId);
        if (!snapshot) return false;
        const pending = await readPending(userId);
        if (cancelled) return true;

        const pendingCount = pending.filter((p) => p.status === "pending").length;
        // Sem plano em cache não dá para saber o limite: não assume free nem
        // mostra upsell — o servidor aplica o limite no envio.
        const cachedPlan = readCachedPlan(userId);
        const reached = cachedPlan
          ? offlineLimitReached(cachedPlan, snapshot.serverCount, pendingCount)
          : false;
        const userPlan: Plan = cachedPlan
          ? getEffectivePlan(cachedPlan.plan, cachedPlan.plan_expires_at)
          : "free";

        applyLoaded(
          snapshot.vehicle,
          latestKnownOdometer(snapshot.serverOdometers, pending, vehicleId),
          snapshot.serverCount + pendingCount,
          userPlan,
          reached,
          cachedPlan !== null
        );
        return true;
      };

      let userId: string | null = null;
      try {
        const supabase = createClient();
        // Falha de rede aqui é LoadError, não "deslogado" — ver
        // lib/supabase-result.ts. Sem rede, getCurrentUserOrOffline devolve a
        // última identidade confirmada.
        const user = await getCurrentUserOrOffline(supabase);
        if (!user) {
          router.push("/login");
          return;
        }
        userId = user.id;
        if (user.offline) {
          if (!(await loadFromLocal(user.id)) && !cancelled) {
            setLoadError(true);
            setCheckingLimit(false);
          }
          return;
        }

        // Fetch vehicle, previous refuel, refuel count (for this vehicle),
        // and user plan in parallel
        const [vehicleRes, prevRefuelRes, countRes, profileRes] =
          await Promise.all([
            supabase
              .from("vehicles")
              .select("id, model, nickname, type, fuel_types")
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
              .eq("vehicle_id", vehicleId)
              .is("inherited_from_transfer_id", null),
            supabase
              .from("profiles")
              .select("plan, plan_expires_at")
              .eq("id", user.id)
              .single(),
          ]);

        // Só PGRST116 é "não existe". Queda de rede vira LoadError, em vez de
        // redirecionar em silêncio para o dashboard.
        const vehicleData = maybeOrThrow(vehicleRes);
        if (!vehicleData) {
          router.push("/dashboard");
          return;
        }

        // Obrigatórios: sem o anterior, o km/L não é calculado; sem a contagem
        // e o perfil, um assinante cai no plano free e vê tela de upgrade.
        const prevRefuels = dataOrThrow(prevRefuelRes);
        const count = countOrThrow(countRes);
        const profile = dataOrThrow(profileRes);

        // Itens ainda na fila também são "o último abastecimento".
        const pending = await readPending(user.id);

        if (cancelled) return;

        const userPlan: Plan = getEffectivePlan(
          profile.plan,
          profile.plan_expires_at
        );
        const limit = PLANS[userPlan].refuelLimitPerVehicle;
        applyLoaded(
          vehicleData,
          latestKnownOdometer(
            prevRefuels.map((r) => Number(r.odometer)),
            pending,
            vehicleId
          ),
          count,
          userPlan,
          !isUnlimited(limit) && count >= limit,
          true
        );
      } catch (error) {
        // As consultas caíram por rede: tenta o cache antes de desistir.
        if (error instanceof LoadError && userId && !cancelled) {
          try {
            if (await loadFromLocal(userId)) return;
          } catch {
            // cai no erro abaixo
          }
        }
        if (cancelled) return;
        setLoadError(true);
        setCheckingLimit(false);
      }
    }

    fetchData();
    return () => {
      cancelled = true;
    };
  }, [vehicleId, router, attempt]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    const usePartial = previousRefuel !== null && odometerMode === "partial";
    let odoVal: number;
    if (usePartial) {
      const partialVal = toNumber(partialOdometer);
      if (!partialVal || partialVal <= 0) {
        setError("Informe os km rodados desde o último abastecimento.");
        return;
      }
      odoVal = previousRefuel!.odometer + partialVal;
    } else {
      odoVal = toNumber(odometer);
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
    }

    const litersVal = toNumber(liters);
    const costVal = toNumber(totalCost);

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

    // Gerado no cliente: a mesma identidade vale para o insert online e para o
    // item da fila, então um request que chegou ao servidor mas perdeu a
    // resposta é deduplicado (23505) no sync em vez de gravar duas vezes.
    const refuelId = crypto.randomUUID();

    // Salva na fila local e volta para o veículo. Só navega depois de gravar:
    // se a fila falhar, o usuário fica na tela com tudo o que digitou.
    const enqueue = async (userId: string): Promise<boolean> => {
      const item: PendingRefuel = {
        id: refuelId,
        user_id: userId,
        vehicle_id: vehicleId,
        odometer: odoVal,
        liters: litersVal,
        total_cost: costVal,
        fuel_type: fuelType,
        notes: notes.trim() || null,
        date,
        created_at: new Date().toISOString(),
        status: "pending",
        error: null,
      };
      try {
        await addPending(item);
        return true;
      } catch {
        setError(SUBMIT_OFFLINE_MESSAGE);
        setLoading(false);
        return false;
      }
    };

    const saveOffline = async (userId: string) => {
      if (!(await enqueue(userId))) return;
      // Sem rede a navegação vira recarga de documento e apagaria o toast: quem
      // mostra é a tela do veículo. Sem sessionStorage, mostra daqui mesmo.
      if (!markOfflineSavedToast(vehicleId)) toast.success(OFFLINE_SAVED_MESSAGE);
      router.push(`/vehicles/${vehicleId}`);
    };

    const supabase = createClient();
    let user;
    let count: number;
    try {
      user = await getCurrentUserOrOffline(supabase);
      if (!user) {
        router.push("/login");
        return;
      }
      if (user.offline) {
        await saveOffline(user.id);
        return;
      }

      // Double-check limit (per vehicle)
      const countRes = await supabase
        .from("refuels")
        .select("*", { count: "exact", head: true })
        .eq("vehicle_id", vehicleId)
        .is("inherited_from_transfer_id", null)
        .abortSignal(AbortSignal.timeout(SUBMIT_QUERY_TIMEOUT_MS));
      if (isNetworkFailure(countRes)) {
        await saveOffline(user.id);
        return;
      }
      count = countOrThrow(countRes);
    } catch {
      // Sem identidade nem fila: fica na tela, com tudo o que foi digitado.
      setError(SUBMIT_OFFLINE_MESSAGE);
      setLoading(false);
      return;
    }

    // Plano desconhecido (abriu offline sem cache): não assume free; o trigger
    // do banco aplica o limite.
    const limit = PLANS[plan].refuelLimitPerVehicle;
    if (planKnown && !isUnlimited(limit) && count >= limit) {
      setError(
        `Limite de abastecimentos atingido no plano ${PLANS[plan].name}.`
      );
      setLoading(false);
      return;
    }

    // Com itens ainda na fila deste veículo, um insert direto gravaria um
    // hodômetro maior na frente deles e o sync os rejeitaria como conflito.
    // Entra na fila junto e sobe tudo em ordem de hodômetro.
    const queued = (await listPending(user.id).catch(() => [] as PendingRefuel[])).filter(
      (p) => p.vehicle_id === vehicleId && p.status === "pending"
    );
    if (queued.length > 0) {
      if (!(await enqueue(user.id))) return;
      let rejected = 0;
      try {
        rejected = (await syncOutbox(supabase, user.id)).rejected;
      } catch {
        // Sem rede: o item segue na fila.
      }
      const mine = (await listPending(user.id).catch(() => [] as PendingRefuel[])).find(
        (p) => p.id === refuelId
      );
      // Mesmos ids dos toasts do OutboxSync: a execução pode ser a mesma.
      if (!mine) {
        toast.success("Abastecimento registrado!", { id: SYNC_OK_TOAST_ID });
      } else if (mine.status === "pending") {
        toast.success(OFFLINE_SAVED_MESSAGE, { id: SYNC_OK_TOAST_ID });
      } else if (rejected > 0) {
        toast.error(rejectedMessage(rejected), { id: SYNC_REJECTED_TOAST_ID });
      }
      router.push(`/vehicles/${vehicleId}`);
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

    const insertRes = await supabase
      .from("refuels")
      .insert({
        id: refuelId,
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
      })
      .abortSignal(AbortSignal.timeout(SUBMIT_QUERY_TIMEOUT_MS));

    const insertError = insertRes.error;
    if (insertError) {
      if (isNetworkFailure(insertRes)) {
        await saveOffline(user.id);
        return;
      } else if (insertError.message?.includes("refuel_limit_reached")) {
        setError(
          planKnown
            ? `Limite de abastecimentos atingido no plano ${PLANS[plan].name}. Faça upgrade para continuar.`
            : "Limite de abastecimentos atingido. Faça upgrade para continuar."
        );
      } else {
        setError("Erro ao registrar abastecimento. Tente novamente.");
      }
      setLoading(false);
      return;
    }

    toast.success("Abastecimento registrado!");
    router.push(`/vehicles/${vehicleId}`);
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
        type="refuel"
        backHref={`/vehicles/${vehicleId}`}
        usageCount={refuelCount}
        usageLimit={PLANS[plan].refuelLimitPerVehicle}
        currentPlan={plan}
        targetPlan={nextPlan(plan)}
      />
    );
  }

  if (!vehicle) return null;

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
                Último: {Number(previousRefuel.odometer).toLocaleString("pt-BR")} km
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
                  previousRefuel && odometer && toNumber(odometer) <= previousRefuel.odometer
                    ? "border-destructive focus-visible:ring-destructive focus-visible:border-destructive"
                    : ""
                }`}
              />
            )}
            {previousRefuel && odometerMode === "partial" ? (
              partialOdometer && toNumber(partialOdometer) > 0 ? (
                <p className="text-[11px] text-muted-foreground mt-1.5 tabular-nums">
                  Total: {(previousRefuel.odometer + toNumber(partialOdometer)).toLocaleString("pt-BR")} km
                </p>
              ) : (
                <p className="text-[11px] text-muted-foreground mt-1.5">
                  Quantos km você rodou desde o último abastecimento?
                </p>
              )
            ) : previousRefuel && odometer && toNumber(odometer) <= previousRefuel.odometer ? (
              <p className="text-[11px] text-destructive mt-1.5">
                O odômetro total deve ser maior que o último registro ({Number(previousRefuel.odometer).toLocaleString("pt-BR")} km).
              </p>
            ) : !previousRefuel && refuelCount === 0 ? (
              <p className="text-[11px] text-muted-foreground mt-1.5">
                Este é o primeiro registro, ele servirá como base para calcular o consumo nos próximos.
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
                      data-testid={`refuel-fuel-${fuel}`}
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
            {loading ? "Registrando..." : "Registrar abastecimento"}
          </Button>
        </form>
      </div>
    </div>
  );
}
