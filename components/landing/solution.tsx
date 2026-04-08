import Link from "next/link";
import { Fuel, Check } from "lucide-react";
import { Button } from "@/components/ui/button";

const benefits = [
  "Registro rápido — menos de 30 segundos",
  "Cálculo de km/L automático",
  "Histórico completo de cada veículo",
];

export function Solution() {
  return (
    <section className="relative overflow-hidden py-12 md:py-20">
      {/* Decorative blob */}
      <div className="pointer-events-none absolute -top-10 right-0 h-64 w-64 translate-x-1/2 rounded-full bg-secondary/10 blur-3xl" />

      <div className="relative mx-auto max-w-7xl px-4 md:px-8">
        <div className="flex flex-col items-center text-center">
          <p className="text-sm font-medium uppercase tracking-wider text-primary">A solução</p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight md:text-3xl">
            O Gasolinha resolve isso pra você
          </h2>
          <p className="mt-3 max-w-xl text-muted-foreground">
            Registre o abastecimento, e o app calcula tudo automaticamente. Sem
            planilha, sem fórmula, sem esforço.
          </p>
        </div>

        {/* Mockup + benefits */}
        <div className="mt-10 flex flex-col items-center gap-8 md:flex-row md:gap-12">
          {/* Mock screen */}
          <div className="w-full max-w-sm rounded-2xl border border-border bg-muted/50 p-6 shadow-lg">
            <div className="mb-4 flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <Fuel className="size-4 text-primary" />
              Último abastecimento
            </div>
            <div className="space-y-3 rounded-xl bg-background p-4 shadow-sm">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Odômetro</span>
                <span className="font-medium tabular-nums">45.230 km</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Litros</span>
                <span className="font-medium tabular-nums">42,5 L</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Valor</span>
                <span className="font-medium tabular-nums">R$ 254,90</span>
              </div>
              <div className="-mx-4 -mb-4 rounded-b-xl border-t border-primary/10 bg-primary/5 p-4">
                <div className="flex justify-between">
                  <span className="text-sm font-medium">Consumo</span>
                  <span className="text-2xl font-bold tabular-nums text-primary">
                    12,4 km/L
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Benefits list */}
          <div className="flex flex-col gap-4">
            {benefits.map((b) => (
              <div key={b} className="flex items-start gap-3">
                <div className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/10">
                  <Check className="size-3 text-primary" />
                </div>
                <span className="text-sm font-medium">{b}</span>
              </div>
            ))}
            <Button
              size="lg"
              className="mt-4 w-fit"
              render={<Link href="/signup" />}
            >
              Experimente grátis
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
