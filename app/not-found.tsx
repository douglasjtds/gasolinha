import type { Metadata } from "next";
import Link from "next/link";
import { Fuel } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyRoad, FuelGaugeDrop } from "@/components/not-found-illustration";

export const metadata: Metadata = {
  title: "Página não encontrada | Gasolinha",
};

export default function NotFound() {
  return (
    <main className="min-h-svh flex flex-col bg-background">
      <div className="flex-1 flex flex-col items-center justify-center px-6 pt-10 text-center">
        <div className="relative flex items-start gap-1 mb-4">
          <span className="mt-9 text-8xl font-extrabold leading-none tracking-tighter text-foreground tabular-nums">
            4
          </span>
          <FuelGaugeDrop className="h-44 w-auto" />
          <span className="mt-9 text-8xl font-extrabold leading-none tracking-tighter text-foreground tabular-nums">
            4
          </span>
          <Fuel
            aria-hidden="true"
            className="absolute right-6 top-[8.5rem] size-7 text-secondary drop-shadow-[0_0_8px_var(--secondary)]"
          />
        </div>

        <div className="w-full max-w-sm">
          <h1 className="text-2xl font-bold text-foreground mb-3">
            Eita, acabou a gasolina!
          </h1>
          <p className="text-muted-foreground mb-6">
            Essa página ficou na reserva e não chegou ao destino. O endereço
            pode ter mudado ou não existe mais.
          </p>

          <div className="flex flex-col gap-3">
            <Button
              size="lg"
              className="h-11 w-full text-base"
              render={<Link href="/" />}
            >
              Voltar pro posto
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="h-11 w-full text-base"
              render={<Link href="/dashboard" />}
            >
              Ver meus abastecimentos
            </Button>
          </div>
        </div>
      </div>

      <footer className="relative mt-4">
        <EmptyRoad className="h-32 w-full" />
        <p className="absolute inset-x-0 bottom-4 text-center text-xs text-muted-foreground">
          <span className="bg-background px-2">Erro 404 · gasolinha.com.br</span>
        </p>
      </footer>
    </main>
  );
}
