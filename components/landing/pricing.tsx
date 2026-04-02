import Link from "next/link";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface PlanFeature {
  label: string;
  included: boolean;
}

interface Plan {
  name: string;
  price: string;
  period: string;
  description: string;
  features: PlanFeature[];
  cta: string;
  href: string;
  popular?: boolean;
}

const plans: Plan[] = [
  {
    name: "Grátis",
    price: "R$ 0",
    period: "",
    description: "Para experimentar sem compromisso",
    features: [
      { label: "1 veículo", included: true },
      { label: "5 registros", included: true },
      { label: "Cálculo de km/L", included: true },
      { label: "Relatórios", included: false },
      { label: "Sem cartão de crédito", included: true },
    ],
    cta: "Começar grátis",
    href: "/signup",
  },
  {
    name: "Básico",
    price: "R$ 9,90",
    period: "/mês",
    description: "Para quem quer acompanhar de verdade",
    features: [
      { label: "1 veículo", included: true },
      { label: "Registros ilimitados", included: true },
      { label: "Cálculo de km/L", included: true },
      { label: "Relatórios básicos", included: true },
      { label: "Suporte prioritário", included: true },
    ],
    cta: "Registrar interesse",
    href: "/signup",
    popular: true,
  },
  {
    name: "Pro",
    price: "R$ 19,90",
    period: "/mês",
    description: "Para quem tem mais de um veículo",
    features: [
      { label: "Até 4 veículos", included: true },
      { label: "Registros ilimitados", included: true },
      { label: "Cálculo de km/L", included: true },
      { label: "Relatórios completos + filtros", included: true },
      { label: "Suporte prioritário", included: true },
    ],
    cta: "Registrar interesse",
    href: "/signup",
  },
];

export function Pricing() {
  return (
    <section id="precos" className="bg-muted/50 py-12 md:py-20">
      <div className="mx-auto max-w-7xl px-4 md:px-8">
        <p className="text-center text-sm font-medium uppercase tracking-wider text-secondary">Preços</p>
        <h2 className="mt-2 text-center text-2xl font-semibold tracking-tight md:text-3xl">
          Planos para cada necessidade
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-center text-muted-foreground">
          Comece grátis e faça upgrade quando precisar. Sem surpresas.
        </p>

        <div className="mx-auto mt-10 grid max-w-4xl gap-4 md:grid-cols-3 md:gap-6">
          {plans.map((plan) => (
            <div
              key={plan.name}
              className={`relative flex flex-col rounded-xl border bg-background p-6 ${
                plan.popular
                  ? "border-2 border-primary shadow-lg shadow-primary/10 md:-translate-y-2"
                  : "border-border"
              }`}
            >
              {plan.popular && (
                <Badge className="absolute -top-2.5 left-1/2 -translate-x-1/2">
                  Mais popular
                </Badge>
              )}

              <h3 className="text-lg font-semibold">{plan.name}</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {plan.description}
              </p>

              <div className="mt-4">
                <span className="text-3xl font-bold tabular-nums">
                  {plan.price}
                </span>
                {plan.period && (
                  <span className="text-sm text-muted-foreground">
                    {plan.period}
                  </span>
                )}
              </div>

              <ul className="mt-6 flex flex-1 flex-col gap-2.5">
                {plan.features.map((f) => (
                  <li key={f.label} className="flex items-center gap-2 text-sm">
                    {f.included ? (
                      <Check className="size-4 shrink-0 text-primary" />
                    ) : (
                      <X className="size-4 shrink-0 text-muted-foreground/50" />
                    )}
                    <span
                      className={
                        f.included ? "" : "text-muted-foreground/60"
                      }
                    >
                      {f.label}
                    </span>
                  </li>
                ))}
              </ul>

              <Button
                className="mt-6 w-full"
                variant={plan.popular ? "default" : "outline"}
                render={<Link href={plan.href} />}
              >
                {plan.cta}
              </Button>
            </div>
          ))}
        </div>

        <p className="mt-8 text-center text-sm text-muted-foreground">
          Precisa de mais?{" "}
          <a
            href="https://wa.me/5531991848090?text=Ol%C3%A1%2C%20gostaria%20de%20saber%20mais%20sobre%20o%20Gasolinha!%20Podemos%20conversar%3F!"
            className="font-medium text-foreground underline underline-offset-4"
          >
            Fale conosco
          </a>
        </p>
      </div>
    </section>
  );
}
