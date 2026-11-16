import { Timer, Calculator, Car, Smartphone, WifiOff } from "lucide-react";

const features = [
  {
    icon: Timer,
    title: "Registre em 30 segundos",
    description:
      "Poucos campos, teclado numérico e interface pensada para o posto. Abasteceu? Registrou.",
    large: true,
    dark: false,
  },
  {
    icon: Calculator,
    title: "Cálculo automático de km/L",
    description:
      "A partir do segundo abastecimento, o consumo é calculado na hora. Zero conta de cabeça.",
    large: false,
    dark: false,
  },
  {
    icon: Car,
    title: "Todos os seus veículos",
    description:
      "Carro, moto, caminhão, o que for; cada um com seu histórico separado e organizado.",
    large: false,
    dark: false,
  },
  {
    icon: Smartphone,
    title: "Instale como app",
    description:
      "Funciona direto do navegador, mas você pode instalar como app. Sem loja, sem download pesado.",
    large: false,
    dark: true,
  },
  {
    icon: WifiOff,
    title: "Sem sinal? Registre mesmo assim",
    description:
      "Sem internet no posto, o abastecimento fica salvo no celular e é enviado sozinho quando a conexão voltar.",
    large: false,
    dark: false,
  },
];

export function Features() {
  return (
    <section id="features" className="bg-muted/50 py-12 md:py-20">
      <div className="mx-auto max-w-7xl px-4 md:px-8">
        <p className="text-center text-sm font-medium uppercase tracking-wider text-secondary">Funcionalidades</p>
        <h2 className="mt-2 text-center text-2xl font-semibold tracking-tight md:text-3xl">
          Tudo que você precisa, nada que não precisa
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-center text-muted-foreground">
          Funcionalidades pensadas para quem quer praticidade no dia a dia.
        </p>

        {/* Bento grid */}
        <div className="mt-10 grid gap-4 sm:grid-cols-2 md:gap-6">
          {features.map((f) => (
            <div
              key={f.title}
              className={`rounded-xl border p-6 ${
                f.large ? "sm:row-span-2 flex flex-col justify-center" : ""
              } ${
                f.dark
                  ? "border-foreground/10 bg-foreground text-background"
                  : "border-border bg-background"
              }`}
            >
              <div
                className={`flex size-10 items-center justify-center rounded-lg ${
                  f.dark ? "bg-secondary/20" : "bg-primary/10"
                }`}
              >
                <f.icon
                  className={`size-5 ${
                    f.dark ? "text-secondary" : "text-primary"
                  }`}
                />
              </div>
              <h3 className="mt-3 text-lg font-semibold">{f.title}</h3>
              <p
                className={`mt-2 text-sm leading-relaxed ${
                  f.dark ? "text-background/70" : "text-muted-foreground"
                }`}
              >
                {f.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
