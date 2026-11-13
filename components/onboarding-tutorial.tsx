"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { TutorialVideo } from "@/components/tutorial-video";
import {
  MAINTENANCE_TEASER_COPY,
  TUTORIAL_COPY,
  TUTORIAL_MEDIA,
  type VisibleClip,
} from "@/lib/tutorial";
import { cn } from "@/lib/utils";

/**
 * Carrossel do tutorial de primeiro uso, num painel que sobe de baixo.
 *
 * Qualquer fechamento passa por `onClose` — botões, toque no fundo, Esc e o
 * "Conhecer os planos" —, porque todos contam como dispensar (quem decide o
 * que gravar é o chamador).
 */
export function OnboardingTutorial({
  open,
  clips,
  isReturningUser,
  onClose,
}: {
  open: boolean;
  clips: VisibleClip[];
  isReturningUser: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={open && clips.length > 0}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className={cn(
          "top-auto bottom-0 left-0 max-w-none translate-x-0 translate-y-0 gap-3 rounded-t-2xl rounded-b-none p-4 pb-[max(1rem,env(safe-area-inset-bottom))]",
          "sm:left-1/2 sm:max-w-md sm:-translate-x-1/2",
          "data-open:slide-in-from-bottom-10 data-closed:slide-out-to-bottom-10"
        )}
      >
        {/* Montado só com o painel aberto: cada abertura começa no 1º clipe. */}
        <TutorialCarousel
          clips={clips}
          isReturningUser={isReturningUser}
          onClose={onClose}
        />
      </DialogContent>
    </Dialog>
  );
}

function TutorialCarousel({
  clips,
  isReturningUser,
  onClose,
}: {
  clips: VisibleClip[];
  isReturningUser: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [index, setIndex] = useState(0);

  const clip = clips[Math.min(index, clips.length - 1)];
  if (!clip) return null;

  const isFirst = index === 0;
  const isLast = index >= clips.length - 1;
  const copy = clip.teaser ? MAINTENANCE_TEASER_COPY : TUTORIAL_COPY[clip.id];

  const next = () => {
    if (isLast) onClose();
    else setIndex((i) => i + 1);
  };

  const back = () => setIndex((i) => Math.max(0, i - 1));

  const goToPlans = () => {
    router.push("/account");
    onClose();
  };

  return (
    <>
      {isReturningUser && (
        <p className="text-xs font-semibold tracking-wide text-primary uppercase">
          Novidade: veja como usar o Gasolinha
        </p>
      )}

      <div className="relative">
        <TutorialVideo
          key={`${clip.id}-${index}`}
          media={TUTORIAL_MEDIA[clip.id]}
          autoPlay
          className="h-[38dvh] w-full"
        />
        {/* No Grátis a manutenção toca como os outros clipes, mas o selo deixa
            claro que a função é dos planos pagos. */}
        {clip.teaser && (
          <span className="absolute top-2 left-2 rounded-md bg-secondary px-2 py-0.5 text-[10px] font-bold text-secondary-foreground uppercase shadow-sm">
            {MAINTENANCE_TEASER_COPY.badge}
          </span>
        )}
      </div>

      <div className="space-y-1">
        <DialogTitle className="text-base font-semibold">{copy.title}</DialogTitle>
        <DialogDescription>{copy.body}</DialogDescription>
      </div>

      {clip.teaser && (
        <Button variant="secondary" className="w-full" onClick={goToPlans}>
          Conhecer os planos
        </Button>
      )}

      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-2">
          <div
            className="flex gap-1"
            role="img"
            aria-label={`Passo ${index + 1} de ${clips.length}`}
          >
            {clips.map((c, i) => (
              <span
                key={c.id}
                className={cn(
                  "h-1.5 rounded-full transition-all",
                  i === index ? "w-4 bg-primary" : "w-1.5 bg-muted-foreground/30"
                )}
              />
            ))}
          </div>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Pular tutorial
          </Button>
        </div>

        <div className="flex gap-2">
          {!isFirst && (
            <Button variant="outline" size="sm" onClick={back}>
              Voltar
            </Button>
          )}
          <Button size="sm" onClick={next}>
            {isLast ? "Concluir" : "Próximo"}
          </Button>
        </div>
      </div>
    </>
  );
}
