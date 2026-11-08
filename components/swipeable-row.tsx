"use client";

import {
  useRef,
  useState,
  useCallback,
  useImperativeHandle,
  forwardRef,
  type ReactNode,
  type TouchEvent,
} from "react";

export type SwipeableRowHandle = {
  close: () => void;
};

type SwipeableRowProps = {
  children: ReactNode;
  actions: ReactNode;
  actionsWidth?: number;
  onOpen?: () => void;
  onClose?: () => void;
  onSwipeRight?: () => void;
  disabled?: boolean;
};

const RIGHT_SWIPE_MAX = 80;
const RIGHT_SWIPE_RESISTANCE = 0.5;
const RIGHT_SWIPE_THRESHOLD = 30;
// Mesmo breakpoint do `sm:hidden` das ações: a partir dele não há o que revelar.
const ACTIONS_HIDDEN_QUERY = "(min-width: 640px)";

const SwipeableRow = forwardRef<SwipeableRowHandle, SwipeableRowProps>(
  function SwipeableRow(
    { children, actions, actionsWidth = 144, onOpen, onClose, onSwipeRight, disabled },
    ref
  ) {
    const [translateX, setTranslateX] = useState(0);
    const [isOpen, setIsOpen] = useState(false);
    const [isDragging, setIsDragging] = useState(false);

    const startXRef = useRef(0);
    const startYRef = useRef(0);
    const currentXRef = useRef(0);
    const directionLockedRef = useRef<"horizontal" | "vertical" | null>(null);
    const justSwipedRightRef = useRef(false);
    const actionsHiddenRef = useRef(false);

    const snapTo = useCallback(
      (target: number) => {
        setIsDragging(false);
        setTranslateX(target);
        if (target === 0) {
          setIsOpen(false);
          onClose?.();
        } else {
          setIsOpen(true);
          onOpen?.();
        }
      },
      [onOpen, onClose]
    );

    useImperativeHandle(ref, () => ({
      close: () => snapTo(0),
    }));

    const handleTouchStart = useCallback((e: TouchEvent) => {
      if (disabled) return;
      const touch = e.touches[0];
      startXRef.current = touch.clientX;
      startYRef.current = touch.clientY;
      directionLockedRef.current = null;
      actionsHiddenRef.current = window.matchMedia(ACTIONS_HIDDEN_QUERY).matches;
      setIsDragging(true);
    }, [disabled]);

    const handleTouchMove = useCallback(
      (e: TouchEvent) => {
        if (disabled || directionLockedRef.current === "vertical") return;

        const touch = e.touches[0];
        const deltaX = touch.clientX - startXRef.current;
        const deltaY = touch.clientY - startYRef.current;

        // Lock direction on first significant movement
        if (!directionLockedRef.current) {
          if (Math.abs(deltaX) < 5 && Math.abs(deltaY) < 5) return;
          directionLockedRef.current =
            Math.abs(deltaX) > Math.abs(deltaY) ? "horizontal" : "vertical";
          if (directionLockedRef.current === "vertical") {
            setIsDragging(false);
            return;
          }
        }

        // Calculate new position relative to current state (open or closed)
        const base = isOpen ? -actionsWidth : 0;
        const raw = base + deltaX;

        let clamped: number;
        if (raw > 0 && onSwipeRight && !isOpen) {
          // Allow rubber-band right swipe with resistance
          clamped = Math.min(RIGHT_SWIPE_MAX, raw * RIGHT_SWIPE_RESISTANCE);
        } else {
          const minX = actionsHiddenRef.current ? 0 : -actionsWidth;
          clamped = Math.max(minX, Math.min(0, raw));
        }

        currentXRef.current = clamped;
        setTranslateX(clamped);
      },
      [disabled, isOpen, actionsWidth, onSwipeRight]
    );

    const handleTouchEnd = useCallback(() => {
      if (disabled || directionLockedRef.current === "vertical") {
        setIsDragging(false);
        return;
      }

      // Right-swipe trigger
      if (onSwipeRight && !isOpen && currentXRef.current >= RIGHT_SWIPE_THRESHOLD) {
        justSwipedRightRef.current = true;
        snapTo(0);
        onSwipeRight();
        // Clear the flag after the synthetic click would have fired
        setTimeout(() => {
          justSwipedRightRef.current = false;
        }, 300);
        return;
      }

      const threshold = -actionsWidth / 2;
      snapTo(currentXRef.current <= threshold ? -actionsWidth : 0);
    }, [disabled, actionsWidth, snapTo, onSwipeRight, isOpen]);

    const handleContentClick = useCallback(() => {
      if (justSwipedRightRef.current) return;
      if (isOpen) snapTo(0);
    }, [isOpen, snapTo]);

    return (
      <div className="relative overflow-hidden rounded-xl">
        {/* Actions behind. Desabilitada, a linha não desliza: sem renderizar as
            ações, um card com fundo translúcido não as deixa aparecer por baixo. */}
        {!disabled && (
          <div
            className={`absolute inset-y-0 right-0 flex sm:hidden ${
              // Fechada, as ações ficam ocultas: senão a cor delas vaza pelo
              // antialias dos cantos arredondados do card por cima. O atraso
              // espera o card terminar de voltar (mesmos 200ms do transform).
              // Depende só da posição, não de isDragging: revelar as ações já
              // no touchstart faz o iOS ver conteúdo surgindo durante o toque,
              // tratá-lo como "hover" e engolir o clique (exigia dois toques).
              translateX === 0
                ? "invisible transition-[visibility] delay-200"
                : ""
            }`}
            style={{ width: actionsWidth }}
          >
            {actions}
          </div>
        )}

        {/* Sliding content. `relative` o põe na frente das ações (absolute):
            sem isso, em repouso (sem transform) as ações seriam pintadas por cima
            e roubariam o toque no lado direito do card. Diferente do transform,
            não cria camada composta, então não traz de volta o artefato de
            recorte do WebKit. */}
        <div
          className="relative"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onClick={handleContentClick}
          style={{
            // Em repouso, sem transform: uma camada composta dentro do pai
            // overflow-hidden + rounded gera artefatos de recorte no WebKit (iOS).
            transform: translateX !== 0 ? `translateX(${translateX}px)` : undefined,
            transition: isDragging ? "none" : "transform 200ms ease-out",
          }}
        >
          {children}
        </div>
      </div>
    );
  }
);

export { SwipeableRow };
