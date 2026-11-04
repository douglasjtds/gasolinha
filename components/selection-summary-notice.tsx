"use client";

import { useEffect, useSyncExternalStore } from "react";
import { ListChecks, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

// Aviso da novidade "resumo de abastecimentos selecionados": aparece em no
// máximo 3 sessões por aparelho e some de vez quando o usuário entra no modo
// seleção (pelo aviso ou pelo botão "Selecionar") ou fecha no X.
// Mesmo modelo do aviso de GNV (components/gnv-notice-banner.tsx).
const VIEWS_KEY = "gasolinha:selection-summary-notice-views";
const DONE_KEY = "gasolinha:selection-summary-notice-done";
const SESSION_KEY = "gasolinha:selection-summary-notice-seen-session";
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

export function markSelectionSummaryNoticeDone() {
  try {
    window.localStorage.setItem(DONE_KEY, String(Date.now()));
  } catch {
    // ignore
  }
  snapshot = { allowed: false };
  subscribers.forEach((cb) => cb());
}

export function SelectionSummaryNotice({
  eligible,
  onTry,
}: {
  eligible: boolean;
  onTry: () => void;
}) {
  const { allowed } = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const visible = allowed && eligible;

  useEffect(() => {
    if (visible) countViewOncePerSession();
  }, [visible]);

  if (!visible) return null;

  return (
    <Card
      className="bg-secondary/10 ring-secondary/30 mb-4"
      data-testid="selection-summary-notice"
    >
      <CardContent className="flex items-center gap-3">
        <div className="rounded-lg bg-secondary/20 p-2 shrink-0">
          <ListChecks className="size-5 text-foreground" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium">Novidade: resumo de uma viagem</p>
          <p className="text-xs text-muted-foreground">
            Marque os abastecimentos de um trecho e veja consumo, km e gasto só
            deles.
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Button
            size="sm"
            onClick={() => {
              markSelectionSummaryNoticeDone();
              onTry();
            }}
          >
            Experimentar
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            onClick={markSelectionSummaryNoticeDone}
            aria-label="Dispensar"
          >
            <X className="size-4" />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
