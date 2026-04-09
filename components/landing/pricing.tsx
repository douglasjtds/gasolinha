import { PricingCards } from "@/components/pricing-cards";
import { EnterpriseBanner } from "@/components/enterprise-banner";

export function Pricing() {
  return (
    <section id="precos" className="bg-muted/50 py-12 md:py-20">
      <div className="mx-auto max-w-7xl px-4 md:px-8">
        <p className="text-center text-sm font-medium uppercase tracking-wider text-secondary">
          Preços
        </p>
        <h2 className="mt-2 text-center text-2xl font-semibold tracking-tight md:text-3xl">
          Planos para cada necessidade
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-center text-muted-foreground">
          Comece grátis e faça upgrade quando precisar. Sem surpresas.
        </p>

        <div className="mx-auto mt-10 max-w-4xl">
          <PricingCards />
          <EnterpriseBanner />
        </div>
      </div>
    </section>
  );
}
