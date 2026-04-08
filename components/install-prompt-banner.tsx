"use client";

import { useState, useSyncExternalStore } from "react";
import { Plus, Share, Smartphone, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: ReadonlyArray<string>;
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

const DISMISS_KEY = "gasolinha:install-prompt-dismissed";

// Module-level store synced via useSyncExternalStore so we can keep
// state in sync with `beforeinstallprompt`/`appinstalled` events and
// the dismissed flag persisted in localStorage — without violating
// the react-hooks/set-state-in-effect lint rule.
type StoreSnapshot = {
  deferredPrompt: BeforeInstallPromptEvent | null;
  dismissed: boolean;
};

let snapshot: StoreSnapshot = { deferredPrompt: null, dismissed: false };
const SERVER_SNAPSHOT: StoreSnapshot = { deferredPrompt: null, dismissed: false };
const subscribers = new Set<() => void>();
let listenersAttached = false;

function notify() {
  subscribers.forEach((cb) => cb());
}

function updateSnapshot(next: Partial<StoreSnapshot>) {
  snapshot = { ...snapshot, ...next };
  notify();
}

function attachListeners() {
  if (listenersAttached || typeof window === "undefined") return;
  listenersAttached = true;

  try {
    if (window.localStorage.getItem(DISMISS_KEY) !== null) {
      snapshot = { ...snapshot, dismissed: true };
    }
  } catch {
    // ignore
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    updateSnapshot({ deferredPrompt: event as BeforeInstallPromptEvent });
  });

  window.addEventListener("appinstalled", () => {
    try {
      window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // ignore
    }
    updateSnapshot({ deferredPrompt: null, dismissed: true });
  });
}

function subscribePromptStore(callback: () => void) {
  attachListeners();
  subscribers.add(callback);
  return () => {
    subscribers.delete(callback);
  };
}

function getPromptSnapshot(): StoreSnapshot {
  return snapshot;
}

function getPromptServerSnapshot(): StoreSnapshot {
  return SERVER_SNAPSHOT;
}

function dismissPrompt() {
  try {
    window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
  } catch {
    // ignore
  }
  updateSnapshot({ dismissed: true });
}

// iOS / standalone: read-once values that never change after page load,
// but still need server-safe snapshots to avoid hydration mismatches.
function noopSubscribe() {
  return () => {};
}

function getIsIOS(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent);
}

function getIsStandalone(): boolean {
  if (window.matchMedia("(display-mode: standalone)").matches) return true;
  const nav = navigator as unknown as { standalone?: boolean };
  return nav.standalone === true;
}

function getIsMobile(): boolean {
  return window.matchMedia("(max-width: 767px)").matches;
}

function getFalse() {
  return false;
}

type Props = {
  vehicleCount: number;
};

export function InstallPromptBanner({ vehicleCount }: Props) {
  const { deferredPrompt, dismissed } = useSyncExternalStore(
    subscribePromptStore,
    getPromptSnapshot,
    getPromptServerSnapshot
  );
  const isIOS = useSyncExternalStore(noopSubscribe, getIsIOS, getFalse);
  const isStandalone = useSyncExternalStore(
    noopSubscribe,
    getIsStandalone,
    getFalse
  );
  const isMobile = useSyncExternalStore(noopSubscribe, getIsMobile, getFalse);
  const [showIOSDialog, setShowIOSDialog] = useState(false);

  if (vehicleCount === 0) return null;
  if (!isMobile) return null;
  if (isStandalone) return null;
  if (dismissed) return null;
  if (!isIOS && !deferredPrompt) return null;

  const handleInstall = async () => {
    if (isIOS) {
      setShowIOSDialog(true);
      return;
    }
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    updateSnapshot({ deferredPrompt: null });
    if (choice.outcome === "accepted") {
      dismissPrompt();
    }
  };

  return (
    <>
      <Card className="bg-primary/5 ring-primary/20">
        <CardContent className="flex items-center gap-3">
          <div className="rounded-lg bg-primary/10 p-2 shrink-0">
            <Smartphone className="size-5 text-primary" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium">Instale o Gasolinha</p>
            <p className="text-xs text-muted-foreground">
              Acesso rápido na tela inicial.
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <Button size="sm" onClick={handleInstall}>
              Instalar
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              onClick={dismissPrompt}
              aria-label="Dispensar"
            >
              <X className="size-4" />
            </Button>
          </div>
        </CardContent>
      </Card>

      <Dialog
        open={showIOSDialog}
        onOpenChange={(open) => setShowIOSDialog(open)}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Instalar no iPhone</DialogTitle>
            <DialogDescription>
              Siga os passos abaixo para adicionar o Gasolinha à sua tela
              inicial.
            </DialogDescription>
          </DialogHeader>

          <ol className="space-y-3 text-sm">
            <li className="flex items-start gap-3">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary tabular-nums">
                1
              </span>
              <div className="flex-1">
                Toque no botão{" "}
                <span className="inline-flex items-center gap-1 font-medium">
                  <Share className="size-3.5" />
                  Compartilhar
                </span>{" "}
                na barra do Safari.
              </div>
            </li>
            <li className="flex items-start gap-3">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary tabular-nums">
                2
              </span>
              <div className="flex-1">
                Role para baixo e toque em{" "}
                <span className="inline-flex items-center gap-1 font-medium">
                  <Plus className="size-3.5" />
                  Adicionar à Tela de Início
                </span>
                .
              </div>
            </li>
            <li className="flex items-start gap-3">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary tabular-nums">
                3
              </span>
              <div className="flex-1">
                Toque em <span className="font-medium">Adicionar</span> no canto
                superior direito.
              </div>
            </li>
          </ol>

          <DialogFooter>
            <Button onClick={() => setShowIOSDialog(false)}>Entendi</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
