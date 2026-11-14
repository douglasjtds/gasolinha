import { test as base, expect } from "@playwright/test";
import { TUTORIAL_DISMISSED_PREFIX } from "@/lib/tutorial";

/**
 * `test` com as mitigações de flake que todo spec precisa, mais captura de
 * erros da página.
 *
 * Três coisas atrapalham o teste e nenhuma delas é o que estamos testando:
 *
 * 1. O service worker (components/service-worker-register.tsx) registra e, no
 *    evento controllerchange, dá window.location.reload() — recarregar a página
 *    no meio de uma interação é flake garantido. Em vez de bloquear /sw.js (o
 *    register falha e a app loga um erro por página, enterrando as falhas de
 *    verdade no log), trocamos navigator.serviceWorker por um dublê cujo
 *    register nunca resolve: nada registra e nada é logado. O dublê expõe só
 *    register/addEventListener/removeEventListener porque é só o que o app usa.
 * 2. O modo Total/Parcial do odômetro persiste em localStorage, então o segundo
 *    run começaria em "parcial" e os campos seriam outros.
 * 3. O banner de instalação do PWA pode cobrir conteúdo; marcá-lo como
 *    dispensado tira ele do caminho.
 * 4. O aviso de novidade do GNV idem. Ele fica dispensado por padrão; o spec
 *    do GNV liga de volta com `test.use({ hideGnvNotice: false })`.
 * 5. O aviso de novidade do resumo de abastecimentos selecionados, na tela do
 *    veículo, segue o mesmo esquema: `hideSelectionSummaryNotice: false` liga.
 *    Idem para o aviso do registro offline, no dashboard: `hideOfflineNotice`.
 * 6. O tutorial de primeiro uso abre sozinho no dashboard e cobre a tela. Ele
 *    fica dispensado por padrão para qualquer usuário, inclusive os criados
 *    dentro de um spec: getItem devolve "1" para toda chave com o prefixo de
 *    dispensa. O spec do tutorial liga de volta com
 *    `test.use({ showTutorial: true })`.
 *
 * A captura de erros existe porque as telas logadas são client components que
 * buscam do Supabase no useEffect e, se a busca falhar, várias delas ficam no
 * spinner para sempre sem mostrar erro nenhum. Quando isso acontece, o teste
 * falha com "element(s) not found" e o motivo real não aparece em lugar algum.
 * Anexar console, pageerror e requisições falhas ao relatório transforma esse
 * tipo de falha em algo diagnosticável sem ter que reproduzir.
 */
export const test = base.extend<{
  preparedPage: void;
  hideGnvNotice: boolean;
  hideSelectionSummaryNotice: boolean;
  hideOfflineNotice: boolean;
  showTutorial: boolean;
}>({
  hideGnvNotice: [true, { option: true }],
  hideSelectionSummaryNotice: [true, { option: true }],
  hideOfflineNotice: [true, { option: true }],
  showTutorial: [false, { option: true }],
  preparedPage: [
    async (
      {
        context,
        page,
        hideGnvNotice,
        hideSelectionSummaryNotice,
        hideOfflineNotice,
        showTutorial,
      },
      use,
      testInfo
    ) => {
      const problemas: string[] = [];

      page.on("pageerror", (erro) => {
        problemas.push(`pageerror: ${erro.message}`);
      });
      page.on("console", (msg) => {
        if (msg.type() === "error") {
          problemas.push(`console.error: ${msg.text()}`);
        }
      });
      page.on("requestfailed", (req) => {
        problemas.push(
          `requisição falhou: ${req.method()} ${req.url()} — ${
            req.failure()?.errorText ?? "motivo desconhecido"
          }`
        );
      });
      // Resposta com erro HTTP não é "requestfailed": a requisição completou.
      // Sem isto, um 401 do Supabase aparece só como "Failed to load resource"
      // no console, sem dizer qual URL.
      page.on("response", (res) => {
        if (res.status() >= 400) {
          problemas.push(
            `HTTP ${res.status()}: ${res.request().method()} ${res.url()}`
          );
        }
      });

      await context.addInitScript(({ esconderAvisoGnv, esconderAvisoSelecao, esconderAvisoOffline, prefixoTutorial }) => {
        if (prefixoTutorial) {
          const getItem = Storage.prototype.getItem;
          Storage.prototype.getItem = function (chave: string) {
            if (String(chave).startsWith(prefixoTutorial)) return "1";
            return getItem.call(this, chave);
          };
        }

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
          if (esconderAvisoGnv) {
            window.localStorage.setItem(
              "gasolinha:gnv-notice-done",
              String(Date.now())
            );
          }
          if (esconderAvisoSelecao) {
            window.localStorage.setItem(
              "gasolinha:selection-summary-notice-done",
              String(Date.now())
            );
          }
          if (esconderAvisoOffline) {
            window.localStorage.setItem(
              "gasolinha:offline-notice-done",
              String(Date.now())
            );
          }
        } catch {
          // localStorage bloqueado não deve derrubar o teste.
        }
      }, {
        esconderAvisoGnv: hideGnvNotice,
        esconderAvisoSelecao: hideSelectionSummaryNotice,
        esconderAvisoOffline: hideOfflineNotice,
        prefixoTutorial: showTutorial ? "" : TUTORIAL_DISMISSED_PREFIX,
      });

      await use();

      if (testInfo.status !== testInfo.expectedStatus && problemas.length > 0) {
        await testInfo.attach("erros-da-pagina.txt", {
          body: problemas.join("\n"),
          contentType: "text/plain",
        });
      }
    },
    { auto: true },
  ],
});

export { expect };
