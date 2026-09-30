"use client";

import { useSyncExternalStore } from "react";
import { TriangleAlert } from "lucide-react";

function detectEnvironment(hostname: string): string | null {
  if (hostname === "localhost" || hostname === "127.0.0.1") return "Local";
  if (hostname.endsWith(".vercel.app")) return "Preview";
  return null;
}

const emptySubscribe = () => () => {};

export function EnvironmentBadge() {
  const hostname = useSyncExternalStore(
    emptySubscribe,
    () => window.location.hostname,
    () => "",
  );

  const env = detectEnvironment(hostname);
  if (!env) return null;

  return (
    <div className="bg-secondary text-secondary-foreground border-b border-border text-xs py-1.5 px-4 flex items-center justify-center gap-2 text-center">
      <TriangleAlert className="size-3 shrink-0" />
      <span>
        <strong>Ambiente de testes ({env})</strong> — pode haver erros ou
        inconsistências de dados. A versão oficial já está no ar: acesse{" "}
        <a
          href="https://www.gasolinha.com.br"
          className="font-semibold underline underline-offset-2 hover:opacity-80"
        >
          www.gasolinha.com.br
        </a>
        .
      </span>
    </div>
  );
}
