import type { Metadata } from "next";
import { Header } from "@/components/landing/header";
import { Hero } from "@/components/landing/hero";
import { Problem } from "@/components/landing/problem";
import { Solution } from "@/components/landing/solution";
import { Maintenance } from "@/components/landing/maintenance";
import { Features } from "@/components/landing/features";
import { HowItWorks } from "@/components/landing/how-it-works";
import { Pricing } from "@/components/landing/pricing";
import { FAQ } from "@/components/landing/faq";
import { CTAFinal } from "@/components/landing/cta-final";
import { Footer } from "@/components/landing/footer";
import { PwaRedirect } from "@/components/pwa-redirect";

export const metadata: Metadata = {
  title: "Gasolinha | Controle de Combustível Simples e Gratuito",
  description:
    "Registre abastecimentos e manutenções em segundos e acompanhe o consumo km/L dos seus veículos. Grátis para começar, sem baixar nada; funciona direto do celular.",
  openGraph: {
    title: "Gasolinha | Controle de Combustível",
    description:
      "Saiba exatamente quanto seu carro gasta. Registre abastecimentos e manutenções e acompanhe o consumo km/L de cada veículo.",
    type: "website",
    locale: "pt_BR",
    siteName: "Gasolinha",
  },
};

export default function Home() {
  return (
    <>
      <PwaRedirect />
      <Header />
      <main>
        <Hero />
        <Problem />
        <Solution />
        <Maintenance />
        <Features />
        <HowItWorks />
        <Pricing />
        <FAQ />
        <CTAFinal />
      </main>
      <Footer />
    </>
  );
}
