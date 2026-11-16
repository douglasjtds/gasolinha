"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  SwipeableRow,
  type SwipeableRowHandle,
} from "@/components/swipeable-row";
import { MaintenanceAlertCard } from "@/components/maintenance-alert-card";
import { MaintenanceDoneDialog } from "@/components/maintenance-done-dialog";
import { MaintenanceReminderEditDialog } from "@/components/maintenance-reminder-edit-dialog";
import { MaintenanceRemindersList } from "@/components/maintenance-reminders-list";
import {
  getRecalculationAfterDelete,
  getAvgConsumption,
  getAvgMonthlySpending,
  getSelectionSummary,
} from "@/lib/refuel-calculations";
import { fuelLabel, fuelUnit, isGasFuel } from "@/lib/fuel-rules";
import { AvgConsumption } from "@/components/avg-consumption";
import { Checkbox } from "@/components/ui/checkbox";
import { RefuelSelectionSummaryDialog } from "@/components/refuel-selection-summary-dialog";
import {
  SelectionSummaryNotice,
  markSelectionSummaryNoticeDone,
} from "@/components/selection-summary-notice";
import { readCache, writeCache, clearCache } from "@/lib/offline-cache";
import { getEffectivePlan, getUserPlan, PLANS, isUnlimited } from "@/lib/plans";
import { readCachedPlan, vehicleFromDashboardCache } from "@/lib/offline-snapshot";
import { OFFLINE_SAVED_MESSAGE, consumeOfflineSavedToast } from "@/lib/refuel-messages";
import { usePendingRefuels } from "@/lib/refuel-outbox";
import { mergeForDisplay } from "@/lib/refuel-sync";
import { PendingRefuelRow, type PendingRow } from "@/components/pending-refuel-row";
import { formatDateBR, getBrasiliaToday } from "@/lib/date";
import { formatBRL } from "@/lib/currency";
import { InfoPopover } from "@/components/info-popover";
import { LoadErrorState } from "@/components/load-error";
import {
  dataOrThrow,
  isNetworkFailure,
  maybeOrThrow,
  getCurrentUser,
  getCurrentUserOrOffline,
} from "@/lib/supabase-result";

import {
  MAINTENANCE_TYPE_LABELS,
  MAINTENANCE_TYPE_ICONS,
  REMINDER_LABELS,
  getPendingAlerts,
  listReminders,
  normalizeMaintenance,
  type Maintenance,
  type MaintenanceAlert,
} from "@/lib/maintenance";
import {
  Car,
  Bike,
  Truck,
  ArrowLeft,
  Plus,
  Gauge,
  Fuel,
  Banknote,
  MapPin,
  Pencil,
  Trash2,
  ChevronRight,
  Wrench,
  Store,
  Paperclip,
  ArrowRightLeft,
  Lock,
} from "lucide-react";
import { MaintenanceAttachmentsView } from "@/components/maintenance-attachments-view";
import { removeAttachmentFiles } from "@/lib/maintenance-attachments";
import { Badge } from "@/components/ui/badge";
import { VehicleTransferDialog } from "@/components/vehicle-transfer-dialog";
import { isInherited, ownRecords } from "@/lib/vehicle-transfer";

type Refuel = {
  id: string;
  odometer: number;
  liters: number;
  total_cost: number;
  fuel_type: string;
  km_per_liter: number | null;
  price_per_liter: number | null;
  km_driven: number | null;
  notes: string | null;
  date: string;
  inherited_from_transfer_id?: string | null;
  created_at: string;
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
  sold_at?: string | null;
  transferred_from_vehicle_id?: string | null;
};

// Herdado com "Valores" desmarcado chega com custo 0: não é R$ 0,00.
function costLabel(row: {
  total_cost: number;
  inherited_from_transfer_id?: string | null;
}): string {
  return isInherited(row) && Number(row.total_cost) === 0
    ? "Valor não informado"
    : formatBRL(row.total_cost);
}

function InheritedBadge() {
  return (
    <Badge variant="outline" className="shrink-0 text-[10px] text-muted-foreground">
      Dono anterior
    </Badge>
  );
}

// dd/mm/aaaa no fuso de Brasília (sold_at é timestamptz).
function formatSoldAt(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "America/Sao_Paulo",
  });
}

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

type TabId = "refuels" | "maintenance";

export default function VehicleDetailPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const vehicleId = params.id as string;

  const initialTab: TabId =
    searchParams.get("tab") === "maintenance" ? "maintenance" : "refuels";

  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  const [refuels, setRefuels] = useState<Refuel[]>([]);
  // Dono da fila local de abastecimentos.
  const [userId, setUserId] = useState<string | null>(null);
  const [maintenances, setMaintenances] = useState<Maintenance[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState<Refuel | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteMaintenanceTarget, setDeleteMaintenanceTarget] =
    useState<Maintenance | null>(null);
  const [deletingMaintenance, setDeletingMaintenance] = useState(false);
  const [detailMaintenanceTarget, setDetailMaintenanceTarget] =
    useState<Maintenance | null>(null);
  const [doneTarget, setDoneTarget] = useState<MaintenanceAlert | null>(null);
  const [editReminderTarget, setEditReminderTarget] =
    useState<MaintenanceAlert | null>(null);
  const [deleteVehicleOpen, setDeleteVehicleOpen] = useState(false);
  const [deletingVehicle, setDeletingVehicle] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [refuelLimit, setRefuelLimit] = useState(5);
  const [maintenanceLimit, setMaintenanceLimit] = useState(0);
  // Offline sem plano em cache: não dá para afirmar limites nem upsell.
  const [planUnknown, setPlanUnknown] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>(initialTab);
  const [openRowId, setOpenRowId] = useState<string | null>(null);
  const [detailTarget, setDetailTarget] = useState<Refuel | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [summaryOpen, setSummaryOpen] = useState(false);
  const rowRefs = useRef<Map<string, SwipeableRowHandle>>(new Map());
  const maintenanceRowRefs = useRef<Map<string, SwipeableRowHandle>>(new Map());
  // A última carga ficou no cache (identidade offline ou consultas que
  // falharam): quando a rede voltar, vale buscar de novo.
  const lastLoadFromCache = useRef(false);

  useEffect(() => {
    let cancelled = false;

    async function fetchData() {
      setLoadError(false);
      let showingCache = false;

      try {
        const supabase = createClient();
        const user = await getCurrentUserOrOffline(supabase);
        if (!user) {
          router.push("/login");
          return;
        }
        if (!cancelled) setUserId(user.id);

        // Com o cache na tela, o plano também vem do cache — online ou não: se
        // as consultas abaixo falharem, o cache não fica com limites do free.
        // Sem plano em cache, não afirma limite nenhum. A carga online sobrescreve.
        const applyCachedPlan = () => {
          const cachedPlan = readCachedPlan(user.id);
          if (cachedPlan) {
            const effective = getEffectivePlan(
              cachedPlan.plan,
              cachedPlan.plan_expires_at
            );
            setRefuelLimit(PLANS[effective].refuelLimitPerVehicle);
            setMaintenanceLimit(PLANS[effective].maintenanceLimitPerVehicle);
            setPlanUnknown(false);
          } else {
            setPlanUnknown(true);
          }
        };

        const cacheKey = `gasolinha:cache:vehicle:${vehicleId}`;
        const cached = readCache<{
          vehicle: Vehicle;
          refuels: Refuel[];
          maintenances?: Maintenance[];
        }>(cacheKey);
        if (cached) {
          setVehicle(cached.data.vehicle);
          setRefuels(cached.data.refuels);
          setMaintenances(
            (cached.data.maintenances ?? [])
              .map(normalizeMaintenance)
              .filter((m): m is Maintenance => m !== null)
          );
          setLoading(false);
          showingCache = true;
          applyCachedPlan();
        } else {
          setLoading(true);
        }

        // Sem rede não há o que buscar: fica o cache (ou o erro com retry).
        if (user.offline) {
          lastLoadFromCache.current = true;
          if (!cached) {
            // Tela só aquecida pelo SW, nunca aberta online: veículo e
            // abastecimentos do cache do dashboard, sem manutenções. Não grava
            // na chave do veículo — não é uma carga completa do servidor.
            const fromDashboard = vehicleFromDashboardCache(
              readCache(`gasolinha:cache:dashboard:${user.id}`),
              vehicleId
            );
            if (!fromDashboard) throw new Error("offline sem cache");
            setVehicle(fromDashboard.vehicle as Vehicle);
            setRefuels(fromDashboard.refuels as Refuel[]);
            setMaintenances([]);
            setLoading(false);
            showingCache = true;
            applyCachedPlan();
          }
          return;
        }

        const [vehicleRes, refuelsRes, maintenancesRes, plan] = await Promise.all([
          supabase
            .from("vehicles")
            .select("*")
            .eq("id", vehicleId)
            .eq("user_id", user.id)
            .or("is_active.eq.true,sold_at.not.is.null")
            .single(),
          supabase
            .from("refuels")
            .select("*")
            .eq("vehicle_id", vehicleId)
            .eq("user_id", user.id)
            .order("date", { ascending: false })
            .order("created_at", { ascending: false }),
          supabase
            .from("maintenances")
            .select("*, maintenance_attachments(*)")
            .eq("vehicle_id", vehicleId)
            .eq("user_id", user.id)
            .order("date", { ascending: false })
            .order("created_at", { ascending: false }),
          getUserPlan(supabase, user.id),
        ]);

        // Só PGRST116 é "não existe". Antes, uma queda de rede aqui apagava
        // todo o cache offline e redirecionava para o dashboard.
        const vehicleData = maybeOrThrow(vehicleRes);
        if (!vehicleData) {
          // Vehicle no longer active (or never existed) — drop stale cache
          clearCache("gasolinha:cache:");
          router.replace("/dashboard");
          return;
        }

        // Obrigatórios: com lista vazia por falha, o writeCache abaixo gravaria
        // "nenhum abastecimento" por cima de dados bons.
        const freshRefuels = dataOrThrow(refuelsRes);
        const freshMaintenances = dataOrThrow(maintenancesRes)
          .map(normalizeMaintenance)
          .filter((m): m is Maintenance => m !== null);
        if (cancelled) return;

        setRefuelLimit(PLANS[plan].refuelLimitPerVehicle);
        setMaintenanceLimit(PLANS[plan].maintenanceLimitPerVehicle);
        setPlanUnknown(false);
        setVehicle(vehicleData);
        setRefuels(freshRefuels);
        setMaintenances(freshMaintenances);
        writeCache(cacheKey, {
          vehicle: vehicleData,
          refuels: freshRefuels,
          maintenances: freshMaintenances,
        });
        lastLoadFromCache.current = false;
        setLoading(false);
      } catch {
        if (cancelled) return;
        if (showingCache) lastLoadFromCache.current = true;
        // Com o cache já na tela, ele fica: é o que o usuário tinha de mais
        // recente. Sem cache, erro com "Tentar novamente".
        if (!showingCache) setLoadError(true);
        setLoading(false);
      }
    }

    fetchData();
    return () => {
      cancelled = true;
    };
  }, [vehicleId, router, attempt]);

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

  // "Salvo offline" marcado pelo formulário: mostrado aqui porque sem rede a
  // navegação até esta tela recarrega o documento e apagaria o toast de lá.
  useEffect(() => {
    if (consumeOfflineSavedToast(vehicleId)) {
      toast.success(OFFLINE_SAVED_MESSAGE, { id: "offline-saved" });
    }
  }, [vehicleId]);

  const pending = usePendingRefuels(userId, vehicleId);
  const displayRefuels = useMemo(
    () => mergeForDisplay(refuels, pending, vehicleId),
    [refuels, pending, vehicleId]
  );
  // Rejeitado nunca será gravado: fora das médias e dos totais.
  const statRefuels = useMemo(
    () => displayRefuels.filter((r) => r.pendingStatus !== "rejected"),
    [displayRefuels]
  );

  // Item que saiu da fila foi enviado (ou descartado): busca as linhas de novo.
  // Sem checar a conexão aqui: a identidade desta tela pode ter sido lida offline
  // e a rede voltou depois; offline o fetch só mantém o cache.
  const pendingCount = pending.length;
  const prevPendingCount = useRef(pendingCount);
  useEffect(() => {
    if (pendingCount < prevPendingCount.current) {
      setAttempt((a) => a + 1);
    }
    prevPendingCount.current = pendingCount;
  }, [pendingCount]);

  const handleOpenRow = useCallback(
    (id: string) => {
      // Close previously open row
      if (openRowId && openRowId !== id) {
        rowRefs.current.get(openRowId)?.close();
      }
      setOpenRowId(id);
    },
    [openRowId]
  );

  const exitSelection = useCallback(() => {
    setSelectionMode(false);
    setSelectedIds(new Set());
    setSummaryOpen(false);
  }, []);

  const enterSelection = useCallback(() => {
    if (openRowId) rowRefs.current.get(openRowId)?.close();
    setOpenRowId(null);
    setSelectionMode(true);
    markSelectionSummaryNoticeDone();
  }, [openRowId]);

  const toggleSelected = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  // Derivados da lista atual, não do estado bruto: a lista em cache é trocada
  // pela do Supabase depois do carregamento e pode perder registros no meio da
  // seleção. Abaixo de 2 registros o botão Cancelar some, então o modo sai junto.
  const selecting = selectionMode && refuels.length >= 2;
  const selectedRefuels = useMemo(
    () => refuels.filter((r) => selectedIds.has(r.id)),
    [refuels, selectedIds]
  );
  const selectionSummary = useMemo(
    () => getSelectionSummary(selectedRefuels),
    [selectedRefuels]
  );

  const handleDelete = useCallback(async () => {
    if (!deleteTarget) return;
    setDeleting(true);

    const supabase = createClient();
    const { error } = await supabase
      .from("refuels")
      .delete()
      .eq("id", deleteTarget.id);

    if (error) {
      toast.error("Erro ao excluir abastecimento.");
      setDeleting(false);
      return;
    }

    // Recalculate neighbor if needed
    const deletedIndex = refuels.findIndex((r) => r.id === deleteTarget.id);
    const candidate = getRecalculationAfterDelete(refuels, deletedIndex);
    // Linha herdada é só leitura no banco (inherited_read_only): o km/L dela
    // fica como veio do dono anterior, e a exclusão não falha por isso.
    const neighbor = candidate
      ? refuels.find((r) => r.id === candidate.refuelId)
      : undefined;
    const recalc = neighbor && isInherited(neighbor) ? null : candidate;

    if (recalc) {
      await supabase
        .from("refuels")
        .update(recalc.updates)
        .eq("id", recalc.refuelId);
    }

    // Update local state
    let nextRefuels: Refuel[] = [];
    setRefuels((prev) => {
      const next = prev.filter((r) => r.id !== deleteTarget.id);
      const updated = recalc
        ? next.map((r) =>
            r.id === recalc.refuelId ? { ...r, ...recalc.updates } : r
          )
        : next;
      nextRefuels = updated;
      return updated;
    });

    if (vehicle) {
      writeCache(`gasolinha:cache:vehicle:${vehicleId}`, {
        vehicle,
        refuels: nextRefuels,
      });
    }

    toast.success("Abastecimento excluído.");
    setDeleteTarget(null);
    setDeleting(false);
    setOpenRowId(null);
  }, [deleteTarget, refuels, vehicle, vehicleId]);

  const handleDeleteMaintenance = useCallback(async () => {
    if (!deleteMaintenanceTarget) return;
    setDeletingMaintenance(true);

    const supabase = createClient();
    const { error } = await supabase
      .from("maintenances")
      .delete()
      .eq("id", deleteMaintenanceTarget.id);

    if (error) {
      toast.error("Erro ao excluir manutenção.");
      setDeletingMaintenance(false);
      return;
    }

    let nextMaintenances: Maintenance[] = [];
    setMaintenances((prev) => {
      const next = prev.filter((m) => m.id !== deleteMaintenanceTarget.id);
      nextMaintenances = next;
      return next;
    });

    if (vehicle) {
      writeCache(`gasolinha:cache:vehicle:${vehicleId}`, {
        vehicle,
        refuels,
        maintenances: nextMaintenances,
      });
    }

    // As linhas saíram por cascade; os arquivos no Storage não, e sem a linha
    // ninguém mais os acharia.
    removeAttachmentFiles(supabase, deleteMaintenanceTarget.attachments);

    toast.success("Manutenção excluída.");
    setDeleteMaintenanceTarget(null);
    setDeletingMaintenance(false);
    setOpenRowId(null);
  }, [deleteMaintenanceTarget, refuels, vehicle, vehicleId]);

  const handleDeleteVehicle = useCallback(async () => {
    if (!vehicle) return;
    setDeletingVehicle(true);

    const supabase = createClient();
    let user;
    try {
      user = await getCurrentUser(supabase);
    } catch {
      toast.error("Sem conexão. Tente excluir de novo.");
      setDeletingVehicle(false);
      return;
    }
    if (!user) {
      router.push("/login");
      return;
    }

    const deleteRes = await supabase
      .from("vehicles")
      .update({ is_active: false })
      .eq("id", vehicleId)
      .eq("user_id", user.id);

    if (deleteRes.error) {
      toast.error(
        isNetworkFailure(deleteRes)
          ? "Sem conexão. Tente excluir de novo."
          : "Erro ao excluir veículo."
      );
      setDeletingVehicle(false);
      return;
    }

    // Invalidate all offline caches so dashboard and detail pages fetch fresh data
    clearCache("gasolinha:cache:");

    toast.success("Veículo excluído.");
    router.replace("/dashboard");
  }, [vehicle, vehicleId, router]);

  const handleMaintenanceUpdated = useCallback(
    (updated: Maintenance) => {
      // Monta a lista fora do updater: o React não garante rodar o updater na
      // hora, e o writeCache gravaria a lista ainda vazia.
      const nextMaintenances = maintenances.map((m) =>
        m.id === updated.id ? updated : m
      );
      setMaintenances(nextMaintenances);

      if (vehicle) {
        writeCache(`gasolinha:cache:vehicle:${vehicleId}`, {
          vehicle,
          refuels,
          maintenances: nextMaintenances,
        });
      }
    },
    [vehicle, vehicleId, refuels, maintenances]
  );

  const handleMarkedDone = useCallback(
    (updated: Maintenance) => {
      handleMaintenanceUpdated(updated);
      toast.success("Manutenção marcada como feita.");
      setDoneTarget(null);
    },
    [handleMaintenanceUpdated]
  );

  const handleReminderSaved = useCallback(
    (updated: Maintenance, removed: boolean) => {
      handleMaintenanceUpdated(updated);
      toast.success(removed ? "Lembrete removido." : "Lembrete atualizado.");
      setEditReminderTarget(null);
    },
    [handleMaintenanceUpdated]
  );

  const currentOdometer = useMemo(() => {
    const fromRefuels = refuels.length > 0 ? Number(refuels[0].odometer) : 0;
    const fromMaint =
      maintenances.length > 0 ? Number(maintenances[0].odometer) : 0;
    const best = Math.max(fromRefuels, fromMaint);
    return best > 0 ? best : null;
  }, [refuels, maintenances]);

  const pendingAlerts = useMemo(
    () => getPendingAlerts(maintenances, currentOdometer, getBrasiliaToday()),
    [maintenances, currentOdometer]
  );

  const reminderEntries = useMemo(
    () => listReminders(maintenances, currentOdometer, getBrasiliaToday()),
    [maintenances, currentOdometer]
  );

  if (loadError) {
    return <LoadErrorState onRetry={() => setAttempt((a) => a + 1)} />;
  }

  if (loading || !vehicle) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="size-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  const Icon = vehicleTypeIcon[vehicle.type] || Car;

  const isSold = vehicle.sold_at != null;
  const ownRefuels = ownRecords(refuels);
  const ownMaintenances = ownRecords(maintenances);
  const refuelReadOnly = (r: Refuel) => isSold || isInherited(r);
  const maintenanceReadOnly = (m: Maintenance) => isSold || isInherited(m);

  // Consumo usa todo o histórico (inclui o do dono anterior e os pendentes);
  // gasto, só o próprio.
  const avgConsumption = getAvgConsumption(statRefuels);

  const { value: avgMonthlySpending, monthsCount } =
    getAvgMonthlySpending(ownRecords(statRefuels));

  const totalKm =
    statRefuels.length >= 2
      ? Number(statRefuels[0].odometer) -
        Number(statRefuels[statRefuels.length - 1].odometer)
      : null;

  return (
    <div className="max-w-150 mx-auto">
      {/* Header */}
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

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="rounded-lg bg-secondary/10 p-2.5 shrink-0">
              <Icon className="size-6 text-secondary" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl font-semibold truncate">{vehicle.model}</h1>
              {vehicle.nickname && (
                <p className="text-xs text-muted-foreground truncate">
                  {vehicle.nickname}
                </p>
              )}
              <p className="text-sm text-muted-foreground truncate">
                {vehicleTypeLabel[vehicle.type]} ·{" "}
                {vehicle.fuel_types.map(fuelLabel).join(", ")}
              </p>
            </div>
          </div>
          {!isSold && (
          <div className="flex items-center gap-1 shrink-0">
            {vehicle.is_active && (
              <Button
                variant="ghost"
                size="icon"
                aria-label="Transferir veículo"
                title="Transferir veículo"
                onClick={() => setTransferOpen(true)}
                className="text-muted-foreground hover:text-secondary"
              >
                <ArrowRightLeft className="size-4" />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              aria-label="Editar veículo"
              render={<Link href={`/vehicles/${vehicleId}/edit`} />}
              className="text-muted-foreground hover:text-secondary"
            >
              <Pencil className="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Excluir veículo"
              onClick={() => setDeleteVehicleOpen(true)}
              className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
          )}
        </div>
        {isSold && vehicle.sold_at && (
          <div
            role="status"
            className="mt-4 flex items-center gap-2 rounded-xl border border-border bg-muted/40 p-3 text-sm text-muted-foreground"
          >
            <Lock className="size-4 shrink-0" />
            <span className="tabular-nums">
              Vendido em {formatSoldAt(vehicle.sold_at)} — somente leitura
            </span>
          </div>
        )}
      </div>

      {!isSold && (
        <VehicleTransferDialog
          vehicleId={vehicleId}
          open={transferOpen}
          onOpenChange={setTransferOpen}
        />
      )}

      {/* Stats */}
      {statRefuels.length > 0 && (
        <div className="grid grid-cols-3 gap-3 mb-6">
          <Card size="sm">
            <CardContent className="text-center">
              <Gauge className="size-4 text-primary mx-auto mb-1" />
              <AvgConsumption
                {...avgConsumption}
                valueClassName="text-lg font-bold tabular-nums"
                labelClassName="text-[11px] text-muted-foreground"
              />
            </CardContent>
          </Card>
          <Card size="sm">
            <CardContent className="text-center">
              <Banknote className="size-4 text-secondary mx-auto mb-1" />
              <p className="text-lg font-bold tabular-nums">
                {avgMonthlySpending > 0 ? formatBRL(avgMonthlySpending) : "—"}
              </p>
              <p className="text-[11px] text-muted-foreground inline-flex items-center gap-1">
                média mensal
                <InfoPopover>
                  Considera apenas os meses em que houve abastecimento
                  registrado ({monthsCount}{" "}
                  {monthsCount === 1 ? "mês" : "meses"} no histórico). Meses sem
                  registro não entram no cálculo.
                </InfoPopover>
              </p>
            </CardContent>
          </Card>
          <Card size="sm">
            <CardContent className="text-center">
              <MapPin className="size-4 text-secondary mx-auto mb-1" />
              <p className="text-lg font-bold tabular-nums">
                {totalKm !== null && totalKm > 0
                  ? totalKm.toLocaleString("pt-BR")
                  : "—"}
              </p>
              <p className="text-[11px] text-muted-foreground">km registrados</p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Maintenance alert card */}
      {!isSold && (
        <MaintenanceAlertCard alerts={pendingAlerts} onSelect={setDoneTarget} />
      )}
      <MaintenanceDoneDialog
        alert={doneTarget}
        vehicleId={vehicleId}
        currentOdometer={currentOdometer}
        onClose={() => setDoneTarget(null)}
        onMarkedDone={handleMarkedDone}
      />

      {/* Segmented control */}
      <div
        role="tablist"
        aria-label="Seções do veículo"
        className="mb-5 inline-flex w-full items-center rounded-xl bg-zinc-100 p-0.5"
      >
        {(
          [
            { id: "refuels", label: "Abastecimentos" },
            { id: "maintenance", label: "Manutenções" },
          ] as const
        ).map((tab) => {
          const isSelected = activeTab === tab.id;
          const showBadge =
            tab.id === "maintenance" && pendingAlerts.length > 0;
          const hasOverdue = pendingAlerts.some((a) => a.status === "overdue");
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => {
                if (tab.id !== activeTab) exitSelection();
                setActiveTab(tab.id);
              }}
              className={`relative flex-1 rounded-lg px-3 py-2 text-sm font-medium transition-all ${
                isSelected
                  ? "bg-white text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab.label}
              {showBadge && (
                <span
                  className={`ml-1.5 inline-flex items-center justify-center rounded-full text-[10px] font-semibold px-1.5 min-w-4 h-4 tabular-nums ${
                    hasOverdue
                      ? "bg-destructive text-white"
                      : "bg-secondary text-secondary-foreground"
                  }`}
                >
                  {pendingAlerts.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {activeTab === "refuels" && (
        <>
          {/* Usage counter + Refuel CTA */}
          {!isSold && (
          <div className="mb-6 space-y-3">
            {!planUnknown && (
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Registros usados</span>
                <span className="tabular-nums font-medium">
                  {isUnlimited(refuelLimit)
                    ? `${ownRefuels.length} registros`
                    : `${ownRefuels.length} de ${refuelLimit}`}
                </span>
              </div>
            )}
            {!planUnknown && !isUnlimited(refuelLimit) && (
              <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    ownRefuels.length >= refuelLimit
                      ? "bg-destructive"
                      : "bg-secondary"
                  }`}
                  style={{
                    width: `${Math.min((ownRefuels.length / refuelLimit) * 100, 100)}%`,
                  }}
                />
              </div>
            )}
            <Button
              variant="secondary"
              className="w-full py-3 h-auto rounded-xl text-sm font-medium active:scale-[0.98] transition-all"
              render={<Link href={`/vehicles/${vehicleId}/refuel/new`} />}
            >
              <Plus className="size-4 mr-2" />
              Novo abastecimento
            </Button>
          </div>
          )}

          {/* Refuel History */}
          <div>
            {!selecting && (
              <SelectionSummaryNotice
                eligible={refuels.length >= 2}
                onTry={enterSelection}
              />
            )}
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-semibold">
                Abastecimentos
                {displayRefuels.length > 0 && (
                  <span className="text-muted-foreground font-normal text-sm ml-2">
                    ({displayRefuels.length})
                  </span>
                )}
              </h2>
              {refuels.length >= 2 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={selecting ? exitSelection : enterSelection}
                  className="text-muted-foreground -mr-2"
                >
                  {selecting ? "Cancelar" : "Selecionar"}
                </Button>
              )}
            </div>

            {displayRefuels.length === 0 ? (
              <Card>
                <CardContent>
                  <div className="flex flex-col items-center py-6 text-center">
                    <div className="rounded-full bg-muted p-3 mb-3">
                      <Fuel className="size-5 text-muted-foreground" />
                    </div>
                    <p className="text-sm text-muted-foreground">
                      Nenhum abastecimento registrado ainda.
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Registre seu primeiro abastecimento para começar a acompanhar o consumo.
                    </p>
                  </div>
                </CardContent>
              </Card>
            ) : (
          <div className="space-y-2">
            {selecting ? (
              <p className="text-[11px] text-muted-foreground mb-2">
                Toque para marcar os abastecimentos
              </p>
            ) : (
              <>
                <p className="text-[11px] text-muted-foreground mb-2 sm:hidden">
                  {isSold
                    ? "Toque para ver detalhes"
                    : "Toque para ver detalhes · arraste ← para editar"}
                </p>
                <p className="hidden sm:block text-[11px] text-muted-foreground mb-2">
                  Clique em um item para ver os detalhes
                </p>
              </>
            )}
            {displayRefuels.map((refuel) =>
              "pendingStatus" in refuel && refuel.pendingStatus ? (
                <PendingRefuelRow
                  key={refuel.id}
                  refuel={refuel as PendingRow}
                />
              ) : (
              <SwipeableRow
                key={refuel.id}
                ref={(handle) => {
                  if (handle) rowRefs.current.set(refuel.id, handle);
                  else rowRefs.current.delete(refuel.id);
                }}
                onOpen={() => handleOpenRow(refuel.id)}
                onClose={() =>
                  setOpenRowId((prev) => (prev === refuel.id ? null : prev))
                }
                onSwipeRight={() => setDetailTarget(refuel)}
                disabled={selecting}
                actionsWidth={refuelReadOnly(refuel) ? 0 : undefined}
                actions={
                  refuelReadOnly(refuel) ? null : (
                  <>
                    <Link
                      href={`/vehicles/${vehicleId}/refuel/${refuel.id}/edit`}
                      className="flex flex-1 flex-col items-center justify-center gap-1 bg-secondary text-secondary-foreground"
                    >
                      <Pencil className="size-4" />
                      <span className="text-[10px] font-medium">Editar</span>
                    </Link>
                    <button
                      onClick={() => setDeleteTarget(refuel)}
                      className="flex flex-1 flex-col items-center justify-center gap-1 bg-destructive text-white"
                    >
                      <Trash2 className="size-4" />
                      <span className="text-[10px] font-medium">Excluir</span>
                    </button>
                  </>
                  )
                }
              >
                <Card
                  size="sm"
                  className={`group/row ring-inset cursor-pointer transition-colors hover:border-primary/40 hover:bg-accent/40 ${
                    selecting && selectedIds.has(refuel.id)
                      ? "border-primary/60 bg-primary/5"
                      : ""
                  }`}
                  onClick={() => {
                    if (selecting) return toggleSelected(refuel.id);
                    if (openRowId) return;
                    setDetailTarget(refuel);
                  }}
                >
                  <CardContent>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        {selecting && (
                          <Checkbox
                            checked={selectedIds.has(refuel.id)}
                            onClick={(e) => e.stopPropagation()}
                            onCheckedChange={() => toggleSelected(refuel.id)}
                            aria-label={`Selecionar abastecimento de ${formatDateBR(refuel.date)}`}
                          />
                        )}
                        <div className="rounded-lg bg-muted p-2 shrink-0">
                          <Fuel className="size-4 text-muted-foreground" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-medium tabular-nums">
                              {Number(refuel.liters).toFixed(1)}
                              {fuelUnit(refuel.fuel_type)}
                            </p>
                            <span className="text-muted-foreground">·</span>
                            <p className="text-sm text-muted-foreground tabular-nums truncate">
                              {costLabel(refuel)}
                            </p>
                          </div>
                          <div className="flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-2">
                            <p className="text-xs text-muted-foreground">
                              {formatDateBR(refuel.date)} ·{" "}
                              {fuelLabel(refuel.fuel_type)}
                              {refuel.km_driven !== null && (
                                <> · {Number(refuel.km_driven).toFixed(0)} km</>
                              )}
                            </p>
                            {isInherited(refuel) && <InheritedBadge />}
                          </div>
                          {refuel.notes?.trim() && (
                            <p
                              className="text-[11px] text-muted-foreground/80 truncate"
                              title={refuel.notes}
                            >
                              {refuel.notes}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {/* Desktop hover actions */}
                        {!refuelReadOnly(refuel) && (
                        <div className={`${selecting ? "hidden" : "hidden sm:flex"} items-center gap-1 opacity-0 group-hover/row:opacity-100 transition-opacity`}>
                          <Link
                            href={`/vehicles/${vehicleId}/refuel/${refuel.id}/edit`}
                            onClick={(e) => e.stopPropagation()}
                            className="rounded-lg p-1.5 text-muted-foreground hover:text-secondary hover:bg-secondary/10 transition-colors"
                          >
                            <Pencil className="size-3.5" />
                          </Link>
                          <button
                            onClick={(e) => { e.stopPropagation(); setDeleteTarget(refuel); }}
                            className="rounded-lg p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                        )}
                        <div className="text-right">
                          {refuel.km_per_liter !== null ? (
                            <>
                              <p className="text-sm font-semibold tabular-nums">
                                {Number(refuel.km_per_liter).toFixed(1)}
                              </p>
                              <p className="text-[10px] text-muted-foreground">
                                km/{fuelUnit(refuel.fuel_type)}
                              </p>
                            </>
                          ) : (
                            <p className="text-xs text-muted-foreground">Base</p>
                          )}
                        </div>
                        <ChevronRight className="size-4 text-muted-foreground/40 -mr-1" />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </SwipeableRow>
              )
            )}
          </div>
        )}
          </div>

          {selecting && (
            <div className="sticky bottom-3 z-10 mt-4 rounded-xl border bg-background/95 px-4 py-3 shadow-sm backdrop-blur supports-backdrop-filter:bg-background/80">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-muted-foreground tabular-nums">
                  {selectedRefuels.length}{" "}
                  {selectedRefuels.length === 1 ? "selecionado" : "selecionados"}
                </span>
                <Button
                  disabled={selectedRefuels.length === 0}
                  onClick={() => setSummaryOpen(true)}
                >
                  Ver resumo
                </Button>
              </div>
            </div>
          )}

          <RefuelSelectionSummaryDialog
            summary={selectionSummary}
            open={summaryOpen && selecting && selectedRefuels.length > 0}
            onOpenChange={setSummaryOpen}
          />
        </>
      )}

      {activeTab === "maintenance" && (
        <>
          {/* Usage counter + Maintenance CTA */}
          {!isSold && (
          <div className="mb-6 space-y-3">
            {planUnknown ? null : maintenanceLimit > 0 ? (
              <>
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Registros usados</span>
                  <span className="tabular-nums font-medium">
                    {isUnlimited(maintenanceLimit)
                      ? `${ownMaintenances.length} registros`
                      : `${ownMaintenances.length} de ${maintenanceLimit}`}
                  </span>
                </div>
                {!isUnlimited(maintenanceLimit) && (
                  <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        ownMaintenances.length >= maintenanceLimit
                          ? "bg-destructive"
                          : "bg-primary"
                      }`}
                      style={{
                        width: `${Math.min((ownMaintenances.length / maintenanceLimit) * 100, 100)}%`,
                      }}
                    />
                  </div>
                )}
              </>
            ) : (
              <div className="rounded-xl border border-dashed border-border bg-muted/30 p-3 text-xs text-muted-foreground">
                Registro de manutenções está disponível nos planos pagos.
              </div>
            )}
            <Button
              variant="outline"
              className="w-full py-3 h-auto rounded-xl text-sm font-medium active:scale-[0.98] transition-all"
              render={<Link href={`/vehicles/${vehicleId}/maintenance/new`} />}
            >
              <Plus className="size-4 mr-2" />
              Nova manutenção
            </Button>
          </div>
          )}

          {/* Lembretes e histórico aparecem em qualquer plano: o Grátis (limite
              0) também vê as manutenções herdadas de uma transferência. */}
          {/* Reminders: todos, não só os que estão vencendo */}
          <MaintenanceRemindersList
            entries={reminderEntries}
            onEdit={setEditReminderTarget}
            onOpenMaintenance={setDetailMaintenanceTarget}
            readOnly={isSold}
          />
          <MaintenanceReminderEditDialog
            reminder={editReminderTarget}
            currentOdometer={currentOdometer}
            onClose={() => setEditReminderTarget(null)}
            onSaved={handleReminderSaved}
          />

          {/* Maintenance History */}
          <div>
            <h2 className="text-base font-semibold mb-3">
              Manutenções
              {maintenances.length > 0 && (
                <span className="text-muted-foreground font-normal text-sm ml-2">
                  ({maintenances.length})
                </span>
              )}
            </h2>

            {maintenances.length === 0 ? (
              <Card>
                <CardContent>
                  <div className="flex flex-col items-center py-6 text-center">
                    <div className="rounded-full bg-muted p-3 mb-3">
                      <Wrench className="size-5 text-muted-foreground" />
                    </div>
                    <p className="text-sm text-muted-foreground">
                      Nenhuma manutenção registrada ainda.
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Anote trocas de óleo, pneus e revisões para ter o histórico completo do veículo.
                    </p>
                  </div>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-2">
                <p className="text-[11px] text-muted-foreground mb-2 sm:hidden">
                  {isSold
                    ? "Toque para ver detalhes"
                    : "Toque para ver detalhes · arraste ← para editar"}
                </p>
                <p className="hidden sm:block text-[11px] text-muted-foreground mb-2">
                  Clique em um item para ver os detalhes
                </p>
                {maintenances.map((maintenance) => {
                  const Icon =
                    maintenance.types.length === 1
                      ? MAINTENANCE_TYPE_ICONS[maintenance.types[0]]
                      : Wrench;
                  const typesLabel = maintenance.types
                    .map((t) => MAINTENANCE_TYPE_LABELS[t])
                    .join(" + ");
                  return (
                    <SwipeableRow
                      key={maintenance.id}
                      ref={(handle) => {
                        if (handle) maintenanceRowRefs.current.set(maintenance.id, handle);
                        else maintenanceRowRefs.current.delete(maintenance.id);
                      }}
                      onOpen={() => handleOpenRow(maintenance.id)}
                      onClose={() =>
                        setOpenRowId((prev) =>
                          prev === maintenance.id ? null : prev
                        )
                      }
                      onSwipeRight={() => setDetailMaintenanceTarget(maintenance)}
                      actionsWidth={
                        maintenanceReadOnly(maintenance) ? 0 : undefined
                      }
                      actions={
                        maintenanceReadOnly(maintenance) ? null : (
                        <>
                          <Link
                            href={`/vehicles/${vehicleId}/maintenance/${maintenance.id}/edit`}
                            className="flex flex-1 flex-col items-center justify-center gap-1 bg-secondary text-secondary-foreground"
                          >
                            <Pencil className="size-4" />
                            <span className="text-[10px] font-medium">Editar</span>
                          </Link>
                          <button
                            onClick={() => setDeleteMaintenanceTarget(maintenance)}
                            className="flex flex-1 flex-col items-center justify-center gap-1 bg-destructive text-white"
                          >
                            <Trash2 className="size-4" />
                            <span className="text-[10px] font-medium">Excluir</span>
                          </button>
                        </>
                        )
                      }
                    >
                      <Card
                        size="sm"
                        className="group/row ring-inset cursor-pointer transition-colors hover:border-primary/40 hover:bg-accent/40"
                        onClick={() => {
                          if (openRowId) return;
                          setDetailMaintenanceTarget(maintenance);
                        }}
                      >
                        <CardContent>
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="rounded-lg bg-muted p-2 shrink-0">
                                <Icon className="size-4 text-muted-foreground" />
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-medium truncate flex items-center gap-1.5">
                                  <span className="truncate">{typesLabel}</span>
                                  {maintenance.attachments.length > 0 && (
                                    <Paperclip
                                      className="size-3 shrink-0 text-muted-foreground"
                                      aria-label="Com anexo"
                                    />
                                  )}
                                </p>
                                <div className="flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-2">
                                  <p className="text-xs text-muted-foreground truncate min-w-0 max-w-full">
                                    {formatDateBR(maintenance.date)} ·{" "}
                                    <span className="tabular-nums">
                                      {Number(maintenance.odometer).toLocaleString("pt-BR")} km
                                    </span>
                                    {maintenance.shop && (
                                      <> · {maintenance.shop}</>
                                    )}
                                  </p>
                                  {isInherited(maintenance) && <InheritedBadge />}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {!maintenanceReadOnly(maintenance) && (
                              <div className="hidden sm:flex items-center gap-1 opacity-0 group-hover/row:opacity-100 transition-opacity">
                                <Link
                                  href={`/vehicles/${vehicleId}/maintenance/${maintenance.id}/edit`}
                                  onClick={(e) => e.stopPropagation()}
                                  className="rounded-lg p-1.5 text-muted-foreground hover:text-secondary hover:bg-secondary/10 transition-colors"
                                >
                                  <Pencil className="size-3.5" />
                                </Link>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setDeleteMaintenanceTarget(maintenance);
                                  }}
                                  className="rounded-lg p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                                >
                                  <Trash2 className="size-3.5" />
                                </button>
                              </div>
                              )}
                              <div className="text-right">
                                <p
                                  className={`tabular-nums ${
                                    isInherited(maintenance) &&
                                    Number(maintenance.total_cost) === 0
                                      ? "text-xs text-muted-foreground"
                                      : "text-sm font-semibold"
                                  }`}
                                >
                                  {costLabel(maintenance)}
                                </p>
                              </div>
                              <ChevronRight className="size-4 text-muted-foreground/40 -mr-1" />
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    </SwipeableRow>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* Delete vehicle confirmation dialog */}
      <Dialog
        open={deleteVehicleOpen}
        onOpenChange={(open) => {
          if (!open && !deletingVehicle) setDeleteVehicleOpen(false);
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Excluir veículo?</DialogTitle>
            <DialogDescription>
              Isso vai excluir permanentemente o veículo{" "}
              <strong className="text-foreground">{vehicle.model}</strong>{" "}
              {refuels.length === 0 ? (
                <>e remover todos os dados associados.</>
              ) : refuels.length === 1 ? (
                <>
                  e o{" "}
                  <strong className="text-foreground">1 abastecimento</strong>{" "}
                  registrado.
                </>
              ) : (
                <>
                  e os{" "}
                  <strong className="text-foreground">
                    {refuels.length} abastecimentos
                  </strong>{" "}
                  registrados.
                </>
              )}
            </DialogDescription>
            <p className="text-sm font-medium text-destructive">
              Essa ação não pode ser desfeita.
            </p>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="destructive"
              onClick={handleDeleteVehicle}
              disabled={deletingVehicle}
              className="active:scale-[0.98] transition-all"
            >
              {deletingVehicle ? "Excluindo..." : "Excluir"}
            </Button>
            <Button
              variant="outline"
              onClick={() => setDeleteVehicleOpen(false)}
              disabled={deletingVehicle}
            >
              Cancelar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete refuel confirmation dialog */}
      <Dialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Excluir abastecimento?</DialogTitle>
            <DialogDescription>
              Tem certeza que deseja excluir o abastecimento de{" "}
              {deleteTarget ? formatDateBR(deleteTarget.date) : ""}? Esta ação não
              pode ser desfeita.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={deleting}
              className="active:scale-[0.98] transition-all"
            >
              {deleting ? "Excluindo..." : "Excluir"}
            </Button>
            <Button
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              disabled={deleting}
            >
              Cancelar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Refuel detail dialog */}
      <Dialog
        open={detailTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDetailTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Detalhes do abastecimento</DialogTitle>
            <DialogDescription>
              {detailTarget ? formatDateBR(detailTarget.date) : ""}{" "}
              {detailTarget ? `· ${fuelLabel(detailTarget.fuel_type)}` : ""}
            </DialogDescription>
            {detailTarget && isInherited(detailTarget) && <InheritedBadge />}
          </DialogHeader>

          {detailTarget && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">Odômetro</p>
                <p className="font-medium tabular-nums">
                  {Number(detailTarget.odometer).toLocaleString("pt-BR")} km
                </p>
              </div>

              <div>
                <p className="text-xs text-muted-foreground">
                  {isGasFuel(detailTarget.fuel_type) ? "Metros cúbicos" : "Litros"}
                </p>
                <p className="font-medium tabular-nums">
                  {Number(detailTarget.liters).toLocaleString("pt-BR", { minimumFractionDigits: 1 })}{" "}
                  {fuelUnit(detailTarget.fuel_type)}
                </p>
              </div>

              <div>
                <p className="text-xs text-muted-foreground">Valor total</p>
                <p className="font-medium tabular-nums">
                  {costLabel(detailTarget)}
                </p>
              </div>

              <div>
                <p className="text-xs text-muted-foreground">
                  {isGasFuel(detailTarget.fuel_type) ? "Preço por m³" : "Preço por litro"}
                </p>
                <p className="font-medium tabular-nums">
                  {detailTarget.price_per_liter !== null &&
                  !(isInherited(detailTarget) && Number(detailTarget.total_cost) === 0)
                    ? formatBRL(detailTarget.price_per_liter)
                    : "—"}
                </p>
              </div>

              <div>
                <p className="text-xs text-muted-foreground">Km rodados</p>
                <p className="font-medium tabular-nums">
                  {detailTarget.km_driven !== null
                    ? `${Number(detailTarget.km_driven).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km`
                    : "—"}
                </p>
              </div>

              <div>
                <p className="text-xs text-muted-foreground">Consumo</p>
                <p className="font-medium tabular-nums">
                  {detailTarget.km_per_liter !== null
                    ? `${Number(detailTarget.km_per_liter).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km/${fuelUnit(detailTarget.fuel_type)}`
                    : "Base"}
                </p>
              </div>

              {detailTarget.notes && (
                <div className="col-span-2">
                  <p className="text-xs text-muted-foreground">Observações</p>
                  <p className="font-medium">{detailTarget.notes}</p>
                </div>
              )}
            </div>
          )}

          {detailTarget && !refuelReadOnly(detailTarget) && (
          <DialogFooter className="flex-row gap-2 sm:flex-row">
            <Button
              variant="outline"
              size="sm"
              className="flex-1"
              onClick={() => {
                if (detailTarget) {
                  router.push(`/vehicles/${vehicleId}/refuel/${detailTarget.id}/edit`);
                }
              }}
            >
              <Pencil className="size-3.5 mr-1.5" />
              Editar
            </Button>
            <Button
              variant="destructive"
              size="sm"
              className="flex-1"
              onClick={() => {
                if (detailTarget) {
                  setDeleteTarget(detailTarget);
                  setDetailTarget(null);
                }
              }}
            >
              <Trash2 className="size-3.5 mr-1.5" />
              Excluir
            </Button>
          </DialogFooter>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete maintenance confirmation dialog */}
      <Dialog
        open={deleteMaintenanceTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteMaintenanceTarget(null);
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Excluir manutenção?</DialogTitle>
            <DialogDescription>
              Tem certeza que deseja excluir{" "}
              {deleteMaintenanceTarget && deleteMaintenanceTarget.types.length === 1
                ? MAINTENANCE_TYPE_LABELS[deleteMaintenanceTarget.types[0]].toLowerCase()
                : "esta manutenção"}{" "}
              de{" "}
              {deleteMaintenanceTarget
                ? formatDateBR(deleteMaintenanceTarget.date)
                : ""}
              ? Esta ação não pode ser desfeita.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="destructive"
              onClick={handleDeleteMaintenance}
              disabled={deletingMaintenance}
              className="active:scale-[0.98] transition-all"
            >
              {deletingMaintenance ? "Excluindo..." : "Excluir"}
            </Button>
            <Button
              variant="outline"
              onClick={() => setDeleteMaintenanceTarget(null)}
              disabled={deletingMaintenance}
            >
              Cancelar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Maintenance detail dialog */}
      <Dialog
        open={detailMaintenanceTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDetailMaintenanceTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {detailMaintenanceTarget
                ? detailMaintenanceTarget.types
                    .map((t) => MAINTENANCE_TYPE_LABELS[t])
                    .join(" + ")
                : "Detalhes da manutenção"}
            </DialogTitle>
            <DialogDescription>
              {detailMaintenanceTarget
                ? formatDateBR(detailMaintenanceTarget.date)
                : ""}
            </DialogDescription>
            {detailMaintenanceTarget && isInherited(detailMaintenanceTarget) && (
              <InheritedBadge />
            )}
          </DialogHeader>

          {detailMaintenanceTarget && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">Odômetro</p>
                <p className="font-medium tabular-nums">
                  {Number(detailMaintenanceTarget.odometer).toLocaleString("pt-BR")} km
                </p>
              </div>

              <div>
                <p className="text-xs text-muted-foreground">Valor</p>
                <p className="font-medium tabular-nums">
                  {costLabel(detailMaintenanceTarget)}
                </p>
              </div>

              {detailMaintenanceTarget.shop && (
                <div className="col-span-2">
                  <p className="text-xs text-muted-foreground">Oficina</p>
                  <p className="font-medium flex items-center gap-1.5">
                    <Store className="size-3.5 text-muted-foreground" />
                    {detailMaintenanceTarget.shop}
                  </p>
                </div>
              )}

              {detailMaintenanceTarget.reminders &&
                (["oil_change", "general_inspection"] as const).map((rt) => {
                  const r = detailMaintenanceTarget.reminders?.[rt];
                  if (!r || (r.odometer == null && r.date == null)) return null;
                  return (
                    <div key={rt} className="col-span-2">
                      <p className="text-xs text-muted-foreground">
                        {REMINDER_LABELS[rt]}
                      </p>
                      <p className="font-medium tabular-nums">
                        {r.odometer != null
                          ? `${Number(r.odometer).toLocaleString("pt-BR")} km`
                          : ""}
                        {r.odometer != null && r.date ? " · " : ""}
                        {r.date ? formatDateBR(r.date) : ""}
                      </p>
                    </div>
                  );
                })}

              {detailMaintenanceTarget.notes && (
                <div className="col-span-2">
                  <p className="text-xs text-muted-foreground">Observações</p>
                  <p className="font-medium">{detailMaintenanceTarget.notes}</p>
                </div>
              )}

              <MaintenanceAttachmentsView
                attachments={detailMaintenanceTarget.attachments}
              />
            </div>
          )}

          {detailMaintenanceTarget &&
            !maintenanceReadOnly(detailMaintenanceTarget) && (
          <DialogFooter className="flex-row gap-2 sm:flex-row">
            <Button
              variant="outline"
              size="sm"
              className="flex-1"
              onClick={() => {
                if (detailMaintenanceTarget) {
                  router.push(
                    `/vehicles/${vehicleId}/maintenance/${detailMaintenanceTarget.id}/edit`
                  );
                }
              }}
            >
              <Pencil className="size-3.5 mr-1.5" />
              Editar
            </Button>
            <Button
              variant="destructive"
              size="sm"
              className="flex-1"
              onClick={() => {
                if (detailMaintenanceTarget) {
                  setDeleteMaintenanceTarget(detailMaintenanceTarget);
                  setDetailMaintenanceTarget(null);
                }
              }}
            >
              <Trash2 className="size-3.5 mr-1.5" />
              Excluir
            </Button>
          </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
