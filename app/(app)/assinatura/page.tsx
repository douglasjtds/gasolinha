"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, Check, Copy, Loader2, QrCode, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PLANS, isPayablePlan, type PayablePlan } from "@/lib/plans";
import { useOfflineStatus } from "@/lib/use-offline-status";

type Charge = {
  abacateId: string;
  brCode: string;
  brCodeBase64: string;
  amountCents: number;
  plan: PayablePlan;
  expiresAt: string | null;
};

const POLL_INTERVAL_MS = 4000;

function formatCents(cents: number) {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function formatCountdown(msLeft: number) {
  const total = Math.max(0, Math.floor(msLeft / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function AssinaturaContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isOffline = useOfflineStatus();

  const planParam = searchParams.get("plano");
  const plan: PayablePlan | null = isPayablePlan(planParam) ? planParam : null;

  const [charge, setCharge] = useState<Charge | null>(null);
  const [loading, setLoading] = useState(false);
  const [paid, setPaid] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [msLeft, setMsLeft] = useState<number | null>(null);

  const createCharge = useCallback(async () => {
    if (!plan) return;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan }),
      });

      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        setError(
          body.error === "billing_unavailable"
            ? "Pagamentos ainda não estão disponíveis. Tente mais tarde."
            : "Não foi possível gerar a cobrança. Tente novamente."
        );
        return;
      }

      setCharge(await response.json());
    } catch {
      setError("Não foi possível gerar a cobrança. Verifique sua conexão.");
    } finally {
      setLoading(false);
    }
  }, [plan]);

  // Polling do status enquanto a cobrança está aberta.
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    if (!charge || paid) return;

    const check = async () => {
      try {
        const response = await fetch(
          `/api/billing/status?id=${encodeURIComponent(charge.abacateId)}`
        );
        if (!response.ok) return;
        const body = await response.json();
        if (body.status === "paid") {
          setPaid(true);
          toast.success("Pagamento confirmado! Seu plano já está ativo.");
        }
      } catch {
        // Offline ou instabilidade: a próxima volta do polling tenta de novo.
      }
    };

    pollRef.current = setInterval(check, POLL_INTERVAL_MS);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [charge, paid]);

  // Contagem regressiva até o QR expirar.
  useEffect(() => {
    if (!charge?.expiresAt || paid) return;
    const target = new Date(charge.expiresAt).getTime();
    if (Number.isNaN(target)) return;

    const tick = () => setMsLeft(target - Date.now());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [charge, paid]);

  const expired = msLeft !== null && msLeft <= 0 && !paid;

  const copyCode = async () => {
    if (!charge) return;
    try {
      await navigator.clipboard.writeText(charge.brCode);
      setCopied(true);
      toast.success("Código copiado!");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Não foi possível copiar. Selecione o código manualmente.");
    }
  };

  if (!plan) {
    return (
      <div className="mx-auto max-w-md space-y-4 text-center">
        <h1 className="text-xl font-semibold">Plano não encontrado</h1>
        <p className="text-sm text-muted-foreground">
          Escolha um plano na sua conta para continuar.
        </p>
        <Button render={<Link href="/account" />}>Ver planos</Button>
      </div>
    );
  }

  const config = PLANS[plan];

  if (paid) {
    return (
      <div className="mx-auto max-w-md space-y-6 text-center">
        <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-primary/10">
          <Check className="size-8 text-primary" />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-semibold">Pagamento confirmado</h1>
          <p className="text-sm text-muted-foreground">
            Seu plano {config.name} já está ativo. Bom proveito!
          </p>
        </div>
        <Button className="w-full" onClick={() => router.push("/dashboard")}>
          Ir para o painel
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md space-y-6">
      <div>
        <Link
          href="/account"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Voltar
        </Link>
      </div>

      <div className="space-y-1">
        <h1 className="text-xl font-semibold">Assinar {config.name}</h1>
        <p className="text-sm text-muted-foreground">
          {formatCents(config.priceCents ?? 0)} por 1 mês, via Pix.
        </p>
      </div>

      {isOffline && (
        <div className="flex items-start gap-3 rounded-2xl border border-border bg-muted/40 p-4">
          <WifiOff className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
          <div className="text-sm">
            <p className="font-medium">Você está offline</p>
            <p className="text-muted-foreground">
              Conecte-se à internet para gerar o código de pagamento.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          {error}
        </div>
      )}

      {!charge ? (
        <Button
          className="w-full"
          onClick={createCharge}
          disabled={loading || isOffline}
        >
          {loading ? (
            <>
              <Loader2 className="mr-2 size-4 animate-spin" />
              Gerando código...
            </>
          ) : (
            <>
              <QrCode className="mr-2 size-4" />
              Gerar código Pix
            </>
          )}
        </Button>
      ) : (
        <div className="space-y-4">
          <div className="rounded-2xl border border-border bg-card p-5 text-center">
            {expired ? (
              <div className="space-y-3 py-6">
                <p className="text-sm text-muted-foreground">
                  Este código expirou.
                </p>
                <Button variant="outline" onClick={createCharge} disabled={loading}>
                  Gerar um novo
                </Button>
              </div>
            ) : (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={
                    charge.brCodeBase64.startsWith("data:")
                      ? charge.brCodeBase64
                      : `data:image/png;base64,${charge.brCodeBase64}`
                  }
                  alt="QR Code para pagamento via Pix"
                  className="mx-auto size-56 rounded-lg"
                />
                {msLeft !== null && (
                  <p className="mt-3 text-sm text-muted-foreground tabular-nums">
                    Expira em {formatCountdown(msLeft)}
                  </p>
                )}
              </>
            )}
          </div>

          {!expired && (
            <>
              <div className="space-y-2">
                <p className="text-sm font-medium">Ou use o Pix copia e cola</p>
                <div className="flex gap-2">
                  <code className="flex-1 truncate rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs">
                    {charge.brCode}
                  </code>
                  <Button variant="outline" size="icon" onClick={copyCode}>
                    {copied ? (
                      <Check className="size-4" />
                    ) : (
                      <Copy className="size-4" />
                    )}
                  </Button>
                </div>
              </div>

              <div className="flex items-center justify-center gap-2 rounded-2xl border border-border bg-muted/30 p-4 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                Aguardando o pagamento...
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default function AssinaturaPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-12">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      }
    >
      <AssinaturaContent />
    </Suspense>
  );
}
