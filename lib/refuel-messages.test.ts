import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  consumeOfflineSavedToast,
  logoutUnsentMessage,
  markOfflineSavedToast,
  notSentMessage,
  rejectedMessage,
  sendingMessage,
  syncedMessage,
  waitingMessage,
} from "@/lib/refuel-messages";

test("singular e plural", () => {
  assert.equal(syncedMessage(1), "1 abastecimento sincronizado");
  assert.equal(syncedMessage(2), "2 abastecimentos sincronizados");
  assert.equal(rejectedMessage(1), "1 abastecimento não pôde ser enviado");
  assert.equal(rejectedMessage(3), "3 abastecimentos não puderam ser enviados");
  assert.equal(waitingMessage(1), "1 abastecimento aguardando envio");
  assert.equal(waitingMessage(2), "2 abastecimentos aguardando envio");
  assert.equal(sendingMessage(1), "Enviando 1 abastecimento…");
  assert.equal(sendingMessage(4), "Enviando 4 abastecimentos…");
  assert.equal(notSentMessage(1), "1 abastecimento não enviado");
  assert.equal(notSentMessage(2), "2 abastecimentos não enviados");
});

// sessionStorage de mentira no global, como no navegador.
function fakeSessionStorage(opts: { throws?: boolean } = {}) {
  const map = new Map<string, string>();
  const guard = () => {
    if (opts.throws) throw new Error("SecurityError");
  };
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => (guard(), map.get(k) ?? null),
      setItem: (k: string, v: string) => (guard(), void map.set(k, v)),
      removeItem: (k: string) => (guard(), void map.delete(k)),
    },
  });
}

afterEach(() => {
  delete (globalThis as { sessionStorage?: unknown }).sessionStorage;
});

test("toast de salvo offline: marcado para o veículo, consumido uma vez só", () => {
  fakeSessionStorage();
  assert.equal(markOfflineSavedToast("v1"), true);
  assert.equal(consumeOfflineSavedToast("v2"), false);
  assert.equal(consumeOfflineSavedToast("v1"), true);
  assert.equal(consumeOfflineSavedToast("v1"), false);
});

test("toast de salvo offline: sem sessionStorage, marcar avisa que não deu", () => {
  assert.equal(markOfflineSavedToast("v1"), false);
  assert.equal(consumeOfflineSavedToast("v1"), false);
  fakeSessionStorage({ throws: true });
  assert.equal(markOfflineSavedToast("v1"), false);
  assert.equal(consumeOfflineSavedToast("v1"), false);
});

test("aviso de logout com itens não enviados, singular e plural", () => {
  assert.equal(
    logoutUnsentMessage(1),
    "Você tem 1 abastecimento que ainda não foi enviado. Ele fica guardado neste aparelho e será enviado quando você entrar de novo nesta conta."
  );
  assert.equal(
    logoutUnsentMessage(3),
    "Você tem 3 abastecimentos que ainda não foram enviados. Eles ficam guardados neste aparelho e serão enviados quando você entrar de novo nesta conta."
  );
});
