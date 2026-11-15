import {
  Wrench,
  Bell,
  Droplet,
  Circle,
  CheckCircle2,
  ArrowRightLeft,
} from "lucide-react";

const bullets = [
  {
    icon: Wrench,
    title: "Três tipos essenciais",
    description: "Óleo, pneus e revisão geral — já cobre a rotina do seu carro.",
  },
  {
    icon: Bell,
    title: "Próxima manutenção",
    description:
      "Anote o km ou a data e veja o alerta aparecer sozinho quando chegar a hora.",
  },
  {
    icon: CheckCircle2,
    title: "Memória completa",
    description:
      "Útil na revenda, na revisão, ou quando precisar explicar o histórico na oficina.",
  },
  {
    icon: ArrowRightLeft,
    title: "Vendeu o carro? O histórico vai junto",
    description:
      "Transfira o veículo para o comprador com todas as manutenções e notas fiscais. Quem compra sabe o que já foi feito; quem vende mostra que cuidou.",
  },
];

export function Maintenance() {
  return (
    <section className="relative overflow-hidden py-12 md:py-20">
      {/* Decorative blob */}
      <div className="pointer-events-none absolute -top-10 left-0 h-64 w-64 -translate-x-1/2 rounded-full bg-primary/10 blur-3xl" />

      <div className="relative mx-auto max-w-7xl px-4 md:px-8">
        <div className="flex flex-col items-center text-center">
          <p className="text-sm font-medium uppercase tracking-wider text-primary">
            Novo
          </p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight md:text-3xl">
            Todo o histórico do seu carro num lugar só
          </h2>
          <p className="mt-3 max-w-xl text-muted-foreground">
            Registre trocas de óleo, pneus e revisões ao lado dos seus abastecimentos. Quando der o tempo ou a quilometragem de trocar o óleo de novo, o Gasolinha te avisa.
          </p>
        </div>

        {/* Bullets + mockup */}
        <div className="mt-10 flex flex-col items-center gap-10 md:flex-row md:gap-12">
          {/* Bullets */}
          <div className="flex flex-1 flex-col gap-5 order-2 md:order-1">
            {bullets.map((b) => {
              const Icon = b.icon;
              return (
                <div key={b.title} className="flex items-start gap-3">
                  <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10">
                    <Icon className="size-4 text-primary" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">{b.title}</p>
                    <p className="text-sm text-muted-foreground">
                      {b.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Mock screen */}
          <div className="flex flex-1 items-center justify-center order-1 md:order-2">
            <div className="w-full max-w-sm rounded-2xl border border-border bg-muted/50 p-6 shadow-lg">
              {/* Segmented control mock */}
              <div className="mb-4 inline-flex w-full items-center rounded-lg bg-zinc-100 p-0.5 text-xs font-medium">
                <div className="flex-1 rounded-md px-3 py-1.5 text-center text-muted-foreground">
                  Abastecimentos
                </div>
                <div className="flex-1 rounded-md bg-white px-3 py-1.5 text-center text-foreground shadow-sm">
                  Manutenções
                </div>
              </div>

              {/* Alert card mock */}
              <div className="mb-3 rounded-xl border border-destructive/30 bg-destructive/5 p-3">
                <div className="flex items-start gap-2">
                  <div className="rounded-lg bg-destructive/10 p-1.5">
                    <Bell className="size-3.5 text-destructive" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-destructive">
                      Troca de óleo vencida
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      passou em 320 km
                    </p>
                  </div>
                </div>
              </div>

              {/* Maintenance items mock */}
              <div className="space-y-2">
                <div className="flex items-center justify-between rounded-xl bg-background p-3 shadow-sm">
                  <div className="flex items-center gap-2">
                    <div className="rounded-lg bg-muted p-1.5">
                      <Droplet className="size-3.5 text-muted-foreground" />
                    </div>
                    <div>
                      <p className="text-xs font-medium">Troca de óleo</p>
                      <p className="text-[10px] text-muted-foreground">
                        12/03/2026 · 44.800 km
                      </p>
                    </div>
                  </div>
                  <p className="text-xs font-semibold tabular-nums">R$ 180</p>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-background p-3 shadow-sm">
                  <div className="flex items-center gap-2">
                    <div className="rounded-lg bg-muted p-1.5">
                      <Circle className="size-3.5 text-muted-foreground" />
                    </div>
                    <div>
                      <p className="text-xs font-medium">Troca de pneus</p>
                      <p className="text-[10px] text-muted-foreground">
                        03/01/2026 · 42.100 km
                      </p>
                    </div>
                  </div>
                  <p className="text-xs font-semibold tabular-nums">R$ 1.240</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
