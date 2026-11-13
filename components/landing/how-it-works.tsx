import { TutorialVideo } from "@/components/tutorial-video";
import { TUTORIAL_MEDIA } from "@/lib/tutorial";

const steps = [
  {
    number: "1",
    media: TUTORIAL_MEDIA.vehicle,
    title: "Cadastre seu veículo",
    description:
      "Nome, tipo de combustível e o odômetro atual. Pronto em 1 minuto.",
  },
  {
    number: "2",
    media: TUTORIAL_MEDIA.refuel,
    title: "Registre o abastecimento",
    description:
      "Quilometragem, litros e valor. O app faz o resto.",
  },
  {
    number: "3",
    media: TUTORIAL_MEDIA.consumption,
    title: "Acompanhe o consumo",
    description:
      "km/L calculado automaticamente com histórico completo para comparar.",
  },
];

export function HowItWorks() {
  return (
    <section id="como-funciona" className="py-12 md:py-20">
      <div className="mx-auto max-w-7xl px-4 md:px-8">
        <p className="text-center text-sm font-medium uppercase tracking-wider text-primary">Como funciona</p>
        <h2 className="mt-2 text-center text-2xl font-semibold tracking-tight md:text-3xl">
          Simples assim
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-center text-muted-foreground">
          Três passos para saber exatamente o consumo do seu veículo.
        </p>

        <div className="relative mt-10">
          {/* Desktop connector line */}
          <div className="pointer-events-none absolute top-[calc(212px*812/375+8px+1.25rem+1.5rem)] right-[16.67%] left-[16.67%] hidden h-px bg-linear-to-r from-primary/30 via-secondary/30 to-primary/30 md:block" />

          <div className="grid gap-8 md:grid-cols-3 md:gap-6">
            {steps.map((s) => (
              <div key={s.number} className="flex flex-col items-center text-center">
                {/* Moldura reserva a proporção do clipe: sem o arquivo, não colapsa. */}
                <div className="w-[220px] shrink-0 overflow-hidden rounded-[2rem] border-4 border-foreground/80 bg-muted shadow-lg">
                  <TutorialVideo
                    media={s.media}
                    autoPlay
                    loop
                    playWhenVisible
                    className="aspect-375/812 rounded-none"
                  />
                </div>
                <div className="relative z-10 mt-5 flex size-12 items-center justify-center rounded-full bg-primary text-xl font-bold text-primary-foreground">
                  {s.number}
                </div>
                <h3 className="mt-4 text-lg font-semibold">{s.title}</h3>
                <p className="mt-2 max-w-xs text-sm text-muted-foreground leading-relaxed">
                  {s.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
