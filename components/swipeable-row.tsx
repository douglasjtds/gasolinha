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
  disabled?: boolean;
};

const SwipeableRow = forwardRef<SwipeableRowHandle, SwipeableRowProps>(
  function SwipeableRow(
    { children, actions, actionsWidth = 144, onOpen, onClose, disabled },
    ref
  ) {
    const [translateX, setTranslateX] = useState(0);
    const [isOpen, setIsOpen] = useState(false);
    const [isDragging, setIsDragging] = useState(false);

    const startXRef = useRef(0);
    const startYRef = useRef(0);
    const currentXRef = useRef(0);
    const directionLockedRef = useRef<"horizontal" | "vertical" | null>(null);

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
        const clamped = Math.max(-actionsWidth, Math.min(0, raw));

        currentXRef.current = clamped;
        setTranslateX(clamped);
      },
      [disabled, isOpen, actionsWidth]
    );

    const handleTouchEnd = useCallback(() => {
      if (disabled || directionLockedRef.current === "vertical") {
        setIsDragging(false);
        return;
      }

      const threshold = -actionsWidth / 2;
      snapTo(currentXRef.current <= threshold ? -actionsWidth : 0);
    }, [disabled, actionsWidth, snapTo]);

    const handleContentClick = useCallback(() => {
      if (isOpen) snapTo(0);
    }, [isOpen, snapTo]);

    return (
      <div className="relative overflow-hidden rounded-xl">
        {/* Actions behind */}
        <div
          className="absolute inset-y-0 right-0 flex"
          style={{ width: actionsWidth }}
        >
          {actions}
        </div>

        {/* Sliding content */}
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onClick={handleContentClick}
          style={{
            transform: `translateX(${translateX}px)`,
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
