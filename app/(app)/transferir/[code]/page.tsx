"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Car, Loader2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { LoadErrorState } from "@/components/load-error";
import { UpsellScreen } from "@/components/upsell-screen";
import { createClient } from "@/lib/supabase/client";
import { PLANS, nextPlan, getEffectivePlan, type Plan } from "@/lib/plans";
import { formatTransferCode, normalizeTransferCode } from "@/lib/vehicle-transfer";

type Preview = {
  vehicle: {
    model: string;
    brand: string | null;
    year: number | null;
    nickname: string | null;
    color: string | null;
    type: string | null;
  };
  counts: { refuels: number; maintenances: number; attachments: number };
  period: { from: string; to: string } | null;
  expiresAt: string;
};

type PreviewError = "expired" | "not_found" | "self";

type LimitInfo = { plan: Plan; vehicleCount: number };

function formatMonth(value: string): string {
  const match = /^(\d{4})-(\d{2})/.exec(value);
  if (match) return `${match[2]}/${match[1]}`;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return `${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

const ERROR_MESSAGES: Record<PreviewError, string> = {
  expired: "Este código expirou ou já foi usado. Peça um novo ao vendedor.",
  not_found: "Código não encontrado.",
  self: "Este veículo já é seu.",
};

export default function TransferirPage() {
  const params = useParams();
  const router = useRouter();
  const rawCode = String(params.code ?? "");
  const code = normalizeTransferCode(rawCode);

  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewError, setPreviewError] = useState<PreviewError | null>(
    code ? null : "not_found"
  );
  const [loadError, setLoadError] = useState(false);
  const [loading, setLoading] = useState(code !== null);
  const [attempt, setAttempt] = useState(0);
  const [accepting, setAccepting] = useState(false);
  const acceptingRef = useRef(false);
  const [limit, setLimit] = useState<LimitInfo | null>(null);

  useEffect(() => {
    if (!code) return;
    let cancelled = false;

    async function load() {
      setLoading(true);
      setLoadError(false);
      try {
        const res = await fetch(`/api/transfers/${code}`);
        if (cancelled) return;
        if (res.ok) {
          setPreview((await res.json()) as Preview);
          setPreviewError(null);
        } else if (res.status === 410) {
          setPreviewError("expired");
        } else if (res.status === 409) {
          setPreviewError("self");
        } else if (res.status === 404 || res.status === 400) {
          setPreviewError("not_found");
        } else {
          setLoadError(true);
        }
      } catch {
        if (!cancelled) setLoadError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [code, attempt]);

  const loadLimitInfo = useCallback(async (): Promise<LimitInfo | null> => {
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return null;
      const [countRes, profileRes] = await Promise.all([
        supabase
          .from("vehicles")
          .select("*", { count: "exact", head: true })
          .eq("user_id", user.id)
          .eq("is_active", true),
        supabase.from("profiles").select("plan, plan_expires_at").eq("id", user.id).single(),
      ]);
      if (countRes.error || profileRes.error || !profileRes.data) return null;
      return {
        plan: getEffectivePlan(profileRes.data.plan, profileRes.data.plan_expires_at),
        vehicleCount: countRes.count ?? 0,
      };
    } catch {
      return null;
    }
  }, []);

  async function handleAccept() {
    if (!code || acceptingRef.current) return;
    acceptingRef.current = true;
    setAccepting(true);
    let succeeded = false;
    try {
      const res = await fetch(`/api/transfers/${code}/accept`, { method: "POST" });
      if (res.ok) {
        const data = (await res.json()) as { vehicleId: string; attachmentWarnings?: number };
        if ((data.attachmentWarnings ?? 0) > 0) {
          toast.warning("Algumas notas não puderam ser copiadas.");
        }
        succeeded = true;
        router.push(`/vehicles/${data.vehicleId}`);
        return;
      }
      if (res.status === 403) {
        const body = await res.json().catch(() => null);
        if (body?.error === "vehicle_limit_reached") {
          const info = await loadLimitInfo();
          if (info) {
            setLimit(info);
            return;
          }
        }
        toast.error("Não foi possível aceitar o veículo.");
      } else if (res.status === 410) {
        setPreview(null);
        setPreviewError("expired");
      } else if (res.status === 409) {
        setPreview(null);
        setPreviewError("self");
      } else if (res.status === 404) {
        setPreview(null);
        setPreviewError("not_found");
      } else {
        toast.error("Não foi possível aceitar o veículo. Tente novamente.");
      }
    } catch {
      toast.error("Não foi possível aceitar o veículo. Verifique sua conexão.");
    } finally {
      // No sucesso fica travado até a navegação terminar.
      if (!succeeded) {
        acceptingRef.current = false;
        setAccepting(false);
      }
    }
  }

  if (limit) {
    return (
      <UpsellScreen
        type="vehicle"
        backHref="/dashboard"
        usageCount={limit.vehicleCount}
        usageLimit={PLANS[limit.plan].vehicleLimit}
        currentPlan={limit.plan}
        targetPlan={nextPlan(limit.plan)}
      />
    );
  }

  if (loadError) {
    return <LoadErrorState onRetry={() => setAttempt((a) => a + 1)} />;
  }

  const backButton = (
    <Button
      variant="ghost"
      size="sm"
      render={<Link href="/dashboard" />}
      className="text-muted-foreground -ml-2 mb-2"
    >
      <ArrowLeft className="size-4 mr-1" />
      Voltar
    </Button>
  );

  if (loading) {
    return (
      <div className="max-w-[480px] mx-auto" aria-busy="true">
        <div className="h-8 w-24 mb-4" />
        <div className="rounded-xl border bg-card p-5 space-y-4 animate-pulse">
          <div className="h-5 w-48 rounded bg-muted" />
          <div className="h-8 w-64 rounded bg-muted" />
          <div className="h-4 w-56 rounded bg-muted" />
          <div className="h-4 w-40 rounded bg-muted" />
          <div className="h-11 w-full rounded bg-muted" />
        </div>
      </div>
    );
  }

  if (previewError || !preview) {
    return (
      <div className="max-w-[480px] mx-auto">
        {backButton}
        <div className="flex flex-col items-center py-16 text-center">
          <div className="rounded-full bg-muted p-4 mb-4">
            <TriangleAlert className="size-8 text-muted-foreground" />
          </div>
          <p className="text-sm text-foreground max-w-xs">
            {ERROR_MESSAGES[previewError ?? "not_found"]}
          </p>
        </div>
      </div>
    );
  }

  const { vehicle, counts, period } = preview;
  const included: string[] = [];
  if (counts.refuels > 0) included.push(plural(counts.refuels, "abastecimento", "abastecimentos"));
  if (counts.maintenances > 0)
    included.push(plural(counts.maintenances, "manutenção", "manutenções"));
  if (counts.attachments > 0) included.push(plural(counts.attachments, "nota", "notas"));

  const subtitle = [vehicle.brand, vehicle.year].filter(Boolean).join(" · ");

  return (
    <div className="max-w-[480px] mx-auto">
      <div className="mb-4">{backButton}</div>
      <div className="rounded-xl border bg-card p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <Car className="size-4" />
          Transferência de veículo
        </div>
        <div>
          <h1 className="text-xl font-semibold">{vehicle.model}</h1>
          {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
          {vehicle.nickname && (
            <p className="text-sm text-muted-foreground">{vehicle.nickname}</p>
          )}
        </div>
        {included.length > 0 && (
          <div className="text-sm tabular-nums">
            <p>{included.join(" · ")}</p>
            {period && (
              <p className="text-muted-foreground">
                de {formatMonth(period.from)} a {formatMonth(period.to)}
              </p>
            )}
          </div>
        )}
        <p className="text-sm text-muted-foreground">
          Os registros do dono anterior ficam só para consulta
        </p>
        <Button className="w-full" size="lg" onClick={handleAccept} disabled={accepting}>
          {accepting && <Loader2 className="size-4 mr-2 animate-spin" />}
          Aceitar veículo
        </Button>
      </div>
      <p className="mt-3 text-center text-xs text-muted-foreground tabular-nums">
        Código {formatTransferCode(code ?? "")}
      </p>
    </div>
  );
}
