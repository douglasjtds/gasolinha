import Link from "next/link";
import { Button } from "@/components/ui/button";

export function CTAFinal() {
  return (
    <section className="relative overflow-hidden bg-foreground py-16 text-background md:py-24">
      {/* Subtle gradient overlay */}
      <div className="pointer-events-none absolute inset-0 bg-linear-to-br from-primary/25 via-transparent to-secondary/15" />

      <div className="relative mx-auto flex max-w-2xl flex-col items-center px-4 text-center md:px-8">
        <h2 className="text-2xl font-bold tracking-tight md:text-4xl">
          Comece a economizar hoje
        </h2>
        <p className="mt-3 text-background/70">
          Grátis, sem cartão de crédito, pronto em 30 segundos.
        </p>
        <Button
          size="lg"
          className="mt-8 shadow-lg shadow-primary/25"
          render={<Link href="/signup" />}
        >
          Começar grátis agora
        </Button>
      </div>
    </section>
  );
}
