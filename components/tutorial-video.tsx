"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { TutorialMedia } from "@/lib/tutorial";
import { cn } from "@/lib/utils";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void) {
  const mql = window.matchMedia(REDUCED_MOTION_QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

function getReducedMotion() {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function getFalse() {
  return false;
}

// play() rejeita quando a mídia falha ou o navegador barra o autoplay. A falha
// de mídia já é tratada pelo onError; o bloqueio só deixa o poster na tela.
function safePlay(video: HTMLVideoElement | null) {
  video?.play()?.catch(() => {});
}

/**
 * Clipe curto do tutorial: mudo, inline, sem controles.
 *
 * - `autoPlay`: toca assim que monta (o tutorial do app).
 * - `playWhenVisible`: só toca enquanto estiver na tela, e não baixa nada antes
 *   disso (`preload="none"`). É o modo da landing, que tem vários clipes.
 * - Com `prefers-reduced-motion: reduce` nada toca sozinho: fica o poster com
 *   os controles nativos, e a pessoa dá play se quiser.
 *
 * Arquivo que não carrega (404, formato não suportado) não pode quebrar a tela:
 * o vídeo some e fica só o fundo neutro. Falha conta como fim do clipe, para
 * que quem espera `onEnded` (o anúncio de manutenção) não fique sem saída.
 */
export function TutorialVideo({
  media,
  autoPlay,
  loop = true,
  playWhenVisible = false,
  onEnded,
  className,
}: {
  media: TutorialMedia;
  autoPlay: boolean;
  loop?: boolean;
  playWhenVisible?: boolean;
  onEnded?: () => void;
  className?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotion,
    getFalse
  );

  const onEndedRef = useRef(onEnded);
  useEffect(() => {
    onEndedRef.current = onEnded;
  });

  useEffect(() => {
    if (!autoPlay || playWhenVisible || reducedMotion || failed) return;
    safePlay(videoRef.current);
  }, [autoPlay, playWhenVisible, reducedMotion, failed]);

  useEffect(() => {
    const video = videoRef.current;
    if (!playWhenVisible || reducedMotion || failed || !video) return;
    if (typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) safePlay(video);
        else video.pause();
      },
      { threshold: 0.5 }
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, [playWhenVisible, reducedMotion, failed]);

  // A <video> e a última <source> podem disparar erro; só o primeiro conta.
  const failedRef = useRef(false);
  const handleFailure = () => {
    if (failedRef.current) return;
    failedRef.current = true;
    setFailed(true);
    onEndedRef.current?.();
  };

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-xl bg-muted",
        className
      )}
    >
      {!failed && (
        <video
          ref={videoRef}
          className="size-full object-contain"
          poster={media.poster}
          muted
          playsInline
          loop={loop}
          controls={reducedMotion}
          preload={playWhenVisible ? "none" : "metadata"}
          onEnded={() => onEndedRef.current?.()}
          onError={handleFailure}
        >
          <source src={media.webm} type="video/webm" />
          {/* Quando todas as fontes falham, o erro dispara na última. */}
          <source src={media.mp4} type="video/mp4" onError={handleFailure} />
        </video>
      )}
    </div>
  );
}
