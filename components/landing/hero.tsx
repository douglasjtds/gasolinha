import Link from "next/link";
import { Fuel, Gauge, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export function Hero() {
  return (
    <section className="relative overflow-hidden">
      {/* Background gradient */}
      <div className="pointer-events-none absolute inset-0 bg-linear-to-br from-primary/8 via-transparent to-secondary/8" />
      {/* Decorative blob */}
      <div className="pointer-events-none absolute -top-24 right-0 h-72 w-72 rounded-full bg-secondary/15 blur-3xl" />

      <div className="relative mx-auto flex max-w-7xl flex-col items-center gap-12 px-4 py-16 md:flex-row md:gap-16 md:px-8 md:py-24">
        {/* Text */}
        <div className="flex flex-1 flex-col items-center text-center md:items-start md:text-left">
          <Badge className="mb-4 border-primary/20 bg-primary/5 text-primary">
            Grátis para começar
          </Badge>
          <h1 className="text-4xl font-bold leading-tight tracking-tight md:text-5xl lg:text-6xl">
            Saiba exatamente quanto seu carro gasta
          </h1>
          <p className="mt-4 max-w-lg text-lg text-muted-foreground">
            Abastecimentos <span className="font-semibold text-foreground">e</span> manutenções — todo o histórico
            do seu carro num só app. Consumo km/L calculado sozinho; sem planilha,
            sem conta de cabeça.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button size="lg" render={<Link href="/signup" />}>
              Começar grátis
            </Button>
            <Button variant="ghost" size="lg" render={<a href="#como-funciona" />}>
              Ver como funciona
            </Button>
          </div>
        </div>

        {/* App mockup placeholder */}
        <div className="flex flex-1 items-center justify-center">
          <div className="relative w-64 -rotate-2 rounded-3xl border border-border/50 bg-foreground p-4 shadow-xl transition-transform duration-300 hover:rotate-0 sm:w-72">
            {/* Phone frame */}
            <div className="rounded-2xl bg-muted/80 p-4">
              {/* Status bar mock */}
              <div className="mb-4 flex items-center justify-between text-xs text-muted-foreground">
                <span className="font-medium">Gasolinha</span>
                <Fuel className="size-4 text-primary" />
              </div>

              {/* km/L display */}
              <div className="mb-4 rounded-xl bg-background p-4 text-center shadow-sm">
                <p className="text-xs text-muted-foreground">Consumo médio</p>
                <p className="text-4xl font-bold tabular-nums text-primary">
                  12,4
                </p>
                <p className="text-sm font-medium text-muted-foreground">
                  km/L
                </p>
              </div>

              {/* Mini stats */}
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg bg-background p-3 text-center shadow-sm">
                  <Gauge className="mx-auto mb-1 size-4 text-secondary" />
                  <p className="text-xs text-muted-foreground">Odômetro</p>
                  <p className="text-sm font-semibold tabular-nums">45.230</p>
                </div>
                <div className="rounded-lg bg-background p-3 text-center shadow-sm">
                  <TrendingUp className="mx-auto mb-1 size-4 text-green-600" />
                  <p className="text-xs text-muted-foreground">Tendência</p>
                  <p className="text-sm font-semibold text-green-600">+0,3</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
