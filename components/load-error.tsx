"use client";

import { RotateCw, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Tela de erro de carregamento, no lugar do spinner quando a busca inicial
 * falha. Mesmo formato do estado vazio do dashboard.
 *
 * "Tentar novamente" refaz a busca sem recarregar a página: com rede instável,
 * um reload pode cair na página /offline do service worker e perder o contexto.
 */
export function LoadErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      <div className="rounded-full bg-muted p-4 mb-4">
        <WifiOff className="size-8 text-muted-foreground" />
      </div>
      <h2 className="text-lg font-semibold text-foreground mb-2">
        Não foi possível carregar
      </h2>
      <p className="text-sm text-muted-foreground mb-6 max-w-xs">
        Verifique sua conexão e tente novamente.
      </p>
      <Button onClick={onRetry}>
        <RotateCw className="size-4 mr-2" />
        Tentar novamente
      </Button>
    </div>
  );
}
