"use client";

import { useSyncExternalStore } from "react";

// "Versão mobile" para efeito de máscara de input: tela de toque. Janela
// estreita no desktop (e o E2E, Chrome desktop a 375px sem toque) não conta.
const COARSE_POINTER_QUERY = "(pointer: coarse)";

function subscribe(onChange: () => void) {
  const mql = window.matchMedia(COARSE_POINTER_QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

function getSnapshot() {
  return window.matchMedia(COARSE_POINTER_QUERY).matches;
}

function getServerSnapshot() {
  return false;
}

export function useCoarsePointer(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
