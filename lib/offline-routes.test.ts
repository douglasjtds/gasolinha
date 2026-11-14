import { afterEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  clearOfflinePages,
  offlineRoutesFor,
  warmOfflineRoutes,
} from "@/lib/offline-routes";

describe("offlineRoutesFor", () => {
  test("dashboard mais a tela e o formulário de cada veículo", () => {
    assert.deepEqual(offlineRoutesFor(["a", "b"]), [
      "/dashboard",
      "/vehicles/a",
      "/vehicles/a/refuel/new",
      "/vehicles/b",
      "/vehicles/b/refuel/new",
    ]);
  });

  test("sem veículos, só o dashboard; id é codificado", () => {
    assert.deepEqual(offlineRoutesFor([]), ["/dashboard"]);
    assert.deepEqual(offlineRoutesFor(["a/b"]).slice(1), [
      "/vehicles/a%2Fb",
      "/vehicles/a%2Fb/refuel/new",
    ]);
  });
});

// navigator.serviceWorker.controller e sessionStorage de mentira.
function fakeBrowser(opts: { controller?: boolean } = {}) {
  const posted: unknown[] = [];
  const store = new Map<string, string>();
  const g = globalThis as Record<string, unknown>;
  const saved = { navigator: Object.getOwnPropertyDescriptor(g, "navigator") };
  Object.defineProperty(g, "navigator", {
    configurable: true,
    value: {
      serviceWorker: {
        controller: opts.controller === false ? null : { postMessage: (m: unknown) => posted.push(m) },
      },
    },
  });
  Object.defineProperty(g, "sessionStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
  });
  restore = () => {
    if (saved.navigator) Object.defineProperty(g, "navigator", saved.navigator);
    else delete g.navigator;
    delete g.sessionStorage;
  };
  return { posted };
}
let restore = () => {};
afterEach(() => restore());

describe("warmOfflineRoutes", () => {
  const warms = (posted: unknown[]) =>
    posted.filter((m) => (m as { type: string }).type === "WARM_ROUTES").length;

  test("aquece uma vez por sessão para o mesmo conjunto de veículos", () => {
    const { posted } = fakeBrowser();
    warmOfflineRoutes(["b", "a"]);
    warmOfflineRoutes(["a", "b"]);
    assert.equal(warms(posted), 1);
    warmOfflineRoutes(["a", "b", "c"]);
    assert.equal(warms(posted), 2);
  });

  test("sem SW controlando a página, não marca: a próxima carga tenta de novo", () => {
    fakeBrowser({ controller: false });
    warmOfflineRoutes(["a"]);
    restore();
    const { posted } = fakeBrowser();
    warmOfflineRoutes(["a"]);
    assert.equal(warms(posted), 1);
  });

  test("o logout (CLEAR_PAGES) esquece o aquecimento da sessão", () => {
    const { posted } = fakeBrowser();
    warmOfflineRoutes(["a"]);
    clearOfflinePages();
    warmOfflineRoutes(["a"]);
    assert.equal(warms(posted), 2);
  });
});
