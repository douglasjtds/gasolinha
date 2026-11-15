"use client";

import { useEffect, useSyncExternalStore } from "react";
import { WifiOff, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

// Aviso da novidade "registro sem internet": aparece em no máximo 3 sessões
// por aparelho e some de vez quando o usuário toca em "Entendi" ou fecha no X.
// Mesmo modelo do aviso de GNV (components/gnv-notice-banner.tsx).
// As chaves ficam fora do prefixo gasolinha:cache:, que o logout e a edição de
// veículo limpam — senão o aviso voltaria a cada saída.
const VIEWS_KEY = "gasolinha:offline-notice-views";
const DONE_KEY = "gasolinha:offline-notice-done";
const SESSION_KEY = "gasolinha:offline-notice-seen-session";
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

export function markOfflineNoticeDone() {
  try {
    window.localStorage.setItem(DONE_KEY, String(Date.now()));
  } catch {
    // ignore
  }
  snapshot = { allowed: false };
  subscribers.forEach((cb) => cb());
}

// Sem veículo não há o que registrar: o aviso espera o primeiro cadastro.
export function OfflineNoticeBanner({ vehicleCount }: { vehicleCount: number }) {
  const { allowed } = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const visible = allowed && vehicleCount > 0;

  useEffect(() => {
    if (visible) countViewOncePerSession();
  }, [visible]);

  if (!visible) return null;

  return (
    <Card className="bg-secondary/10 ring-secondary/30" data-testid="offline-notice">
      <CardContent className="flex items-center gap-3">
        <div className="rounded-lg bg-secondary/20 p-2 shrink-0">
          <WifiOff className="size-5 text-foreground" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium">Novidade: registre sem internet</p>
          <p className="text-xs text-muted-foreground">
            Sem sinal no posto? Registre o abastecimento mesmo assim: ele fica
            salvo no aparelho, aparece como Pendente e é enviado sozinho quando
            a internet voltar.
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Button size="sm" onClick={markOfflineNoticeDone}>
            Entendi
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            onClick={markOfflineNoticeDone}
            aria-label="Dispensar"
          >
            <X className="size-4" />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
