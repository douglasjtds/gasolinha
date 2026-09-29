import { test as base, expect } from "@playwright/test";

/**
 * `test` com as mitigações de flake que todo spec precisa.
 *
 * Três coisas atrapalham o teste e nenhuma delas é o que estamos testando:
 *
 * 1. O service worker (components/service-worker-register.tsx) registra e, no
 *    evento controllerchange, dá window.location.reload() — recarregar a página
 *    no meio de uma interação é flake garantido. Em vez de bloquear /sw.js (o
 *    register falha e a app loga um erro por página, enterrando as falhas de
 *    verdade no log), trocamos navigator.serviceWorker por um dublê cujo
 *    register nunca resolve: nada registra e nada é logado.
 * 2. O modo Total/Parcial do odômetro persiste em localStorage, então o segundo
 *    run começaria em "parcial" e os campos seriam outros.
 * 3. O banner de instalação do PWA pode cobrir conteúdo; marcá-lo como
 *    dispensado tira ele do caminho.
 */
export const test = base.extend<{ preparedPage: void }>({
  preparedPage: [
    async ({ context }, use) => {
      await context.addInitScript(() => {
        Object.defineProperty(navigator, "serviceWorker", {
          configurable: true,
          get: () => ({
            register: () => new Promise(() => {}),
            addEventListener: () => {},
            removeEventListener: () => {},
          }),
        });

        try {
          window.localStorage.setItem("gasolinha:odometer-input-mode", "total");
          window.localStorage.setItem(
            "gasolinha:install-prompt-dismissed",
            String(Date.now())
          );
        } catch {
          // localStorage bloqueado não deve derrubar o teste.
        }
      });

      await use();
    },
    { auto: true },
  ],
});

export { expect };
