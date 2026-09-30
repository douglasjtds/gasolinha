"use client";

import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { Fuel, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { isFuelDisallowed } from "@/lib/fuel-rules";

// Aviso da novidade GNV: aparece em no máximo 3 sessões por aparelho e some
// de vez quando o usuário edita qualquer veículo ou fecha no X.
const VIEWS_KEY = "gasolinha:gnv-notice-views";
const DONE_KEY = "gasolinha:gnv-notice-done";
const SESSION_KEY = "gasolinha:gnv-notice-seen-session";
const MAX_VIEWS = 3;

type StoreSnapshot = { allowed: boolean };

const SERVER_SNAPSHOT: StoreSnapshot = { allowed: false };
let snapshot: StoreSnapshot | null = null;
const subscribers = new Set<() => void>();

function readSnapshot(): StoreSnapshot {
  try {
    if (window.localStorage.getItem(DONE_KEY) !== null) return { allowed: false };
    // A sessão que já contou uma exibição continua mostrando o aviso, mesmo
    // que ela tenha sido a terceira.
    if (window.sessionStorage.getItem(SESSION_KEY) !== null) return { allowed: true };
    const views = Number(window.localStorage.getItem(VIEWS_KEY) ?? 0);
    return { allowed: views < MAX_VIEWS };
  } catch {
    // Storage bloqueado: sem como contar, melhor não insistir.
    return { allowed: false };
  }
}

function subscribe(callback: () => void) {
  subscribers.add(callback);
  return () => {
    subscribers.delete(callback);
  };
}

function getSnapshot(): StoreSnapshot {
  snapshot ??= readSnapshot();
  return snapshot;
}

function getServerSnapshot(): StoreSnapshot {
  return SERVER_SNAPSHOT;
}

function countViewOncePerSession() {
  try {
    if (window.sessionStorage.getItem(SESSION_KEY) !== null) return;
    window.sessionStorage.setItem(SESSION_KEY, "1");
    const views = Number(window.localStorage.getItem(VIEWS_KEY) ?? 0);
    window.localStorage.setItem(VIEWS_KEY, String(views + 1));
  } catch {
    // ignore
  }
}

export function markGnvNoticeDone() {
  try {
    window.localStorage.setItem(DONE_KEY, String(Date.now()));
  } catch {
    // ignore
  }
  snapshot = { allowed: false };
  subscribers.forEach((cb) => cb());
}

type Vehicle = {
  id: string;
  model: string;
  nickname: string | null;
  type: string;
  fuel_types: string[];
};

export function GnvNoticeBanner({ vehicles }: { vehicles: Vehicle[] }) {
  const { allowed } = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const eligible = vehicles.filter(
    (v) => !isFuelDisallowed(v.type, "cng") && !v.fuel_types.includes("cng")
  );
  const visible = allowed && eligible.length > 0;

  useEffect(() => {
    if (visible) countViewOncePerSession();
  }, [visible]);

  if (!visible) return null;

  const target = eligible[0];
  const description =
    eligible.length === 1
      ? `${target.nickname || target.model} tem kit gás? Adicione GNV ao veículo. Os abastecimentos já registrados não mudam.`
      : "Algum veículo tem kit gás? Adicione GNV na edição dele. Os abastecimentos já registrados não mudam.";

  return (
    <Card className="bg-secondary/10 ring-secondary/30" data-testid="gnv-notice">
      <CardContent className="flex items-center gap-3">
        <div className="rounded-lg bg-secondary/20 p-2 shrink-0">
          <Fuel className="size-5 text-foreground" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium">Novidade: agora tem GNV</p>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Button size="sm" render={<Link href={`/vehicles/${target.id}/edit`} />}>
            Adicionar
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            onClick={markGnvNoticeDone}
            aria-label="Dispensar"
          >
            <X className="size-4" />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
