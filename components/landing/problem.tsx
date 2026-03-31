import { Notebook, Calculator, BarChart3 } from "lucide-react";

const problems = [
  {
    icon: Notebook,
    title: "Controle manual",
    description:
      "Anotar quilometragem, litros e valor a cada abastecimento? Ninguém merece esse trabalho.",
  },
  {
    icon: Calculator,
    title: "Cálculos trabalhosos",
    description:
      "Calcular km/L toda vez no papel ou na calculadora do celular é chato e fácil de errar.",
  },
  {
    icon: BarChart3,
    title: "Sem histórico",
    description:
      "Sem um registro organizado, você nunca sabe se o consumo piorou ou se aquele posto compensa.",
  },
];

export function Problem() {
  return (
    <section className="bg-muted/50 py-12 md:py-20">
      <div className="mx-auto max-w-7xl px-4 md:px-8">
        <p className="text-center text-sm font-medium uppercase tracking-wider text-primary">O problema</p>
        <h2 className="mt-2 text-center text-2xl font-semibold tracking-tight md:text-3xl">
          Controlar o consumo do carro não deveria ser difícil
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-center text-muted-foreground">
          Mas para a maioria dos motoristas, é assim que funciona hoje:
        </p>

        <div className="mt-10 grid gap-4 sm:grid-cols-3 md:gap-6">
          {problems.map((p) => (
            <div
              key={p.title}
              className="rounded-xl border border-border bg-background p-6"
            >
              <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10">
                <p.icon className="size-5 text-primary" />
              </div>
              <h3 className="mt-3 text-lg font-semibold">{p.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
                {p.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
