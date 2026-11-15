// Testes do public/sw.js, que é JS puro servido como está (sem bundler). O
// arquivo é carregado num contexto node:vm com `self`, `caches`, `fetch` e
// timers de mentira; as declarações de função dele viram globais do contexto.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const SOURCE = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const ORIGIN = "https://app.test";

type Timer = { fn: () => void; ms: number };

function loadSw(opts: { fetch?: (req: unknown) => Promise<Response>; pages?: Record<string, Response> } = {}) {
  const timers: Timer[] = [];
  const stores: Record<string, Map<string, Response>> = {
    "gasolinha-pages-v2": new Map(Object.entries(opts.pages ?? {})),
    "gasolinha-static-v2": new Map([["/offline", new Response("offline page")]]),
  };
  const keyOf = (req: unknown) =>
    typeof req === "string" ? req : (req as { url: string }).url;
  const cacheFor = (name: string) => {
    const map = (stores[name] ??= new Map());
    return {
      match: async (req: unknown, o?: { ignoreSearch?: boolean }) => {
        let key = keyOf(req);
        if (o?.ignoreSearch) key = key.split("?")[0];
        return map.get(key) ?? map.get(new URL(key, ORIGIN).pathname);
      },
      put: async (req: unknown, res: Response) => void map.set(keyOf(req), res),
      add: async () => {},
      addAll: async () => {},
    };
  };
  const ctx: Record<string, unknown> = {
    URL,
    Response,
    Promise,
    console,
    setTimeout: (fn: () => void, ms: number) => timers.push({ fn, ms }),
    clearTimeout: () => {},
    fetch: opts.fetch ?? (() => new Promise(() => {})),
    caches: {
      open: async (name: string) => cacheFor(name),
      keys: async () => Object.keys(stores),
      delete: async (name: string) => delete stores[name],
    },
  };
  ctx.self = Object.assign(ctx, {
    location: new URL(ORIGIN),
    addEventListener: () => {},
    skipWaiting: () => {},
    clients: { claim: () => {} },
  });
  vm.createContext(ctx);
  vm.runInContext(SOURCE, ctx);
  const fn = <T>(name: string) => vm.runInContext(name, ctx) as T;
  return { ctx, fn, timers, stores };
}

const u = (path: string) => new URL(path, ORIGIN);

describe("sw.js — allowlist do cache de páginas", () => {
  const { fn } = loadSw();
  const isOfflinePage = fn<(u: URL) => boolean>("isOfflinePage");
  const canStorePage = fn<(u: URL) => boolean>("canStorePage");

  test("isOfflinePage aceita só /dashboard e /vehicles/** da mesma origem", () => {
    assert.equal(isOfflinePage(u("/dashboard")), true);
    assert.equal(isOfflinePage(u("/vehicles/abc")), true);
    assert.equal(isOfflinePage(u("/vehicles/abc/refuel/new")), true);
    for (const p of ["/", "/login", "/offline", "/account", "/assinatura", "/api/x", "/dashboardx"]) {
      assert.equal(isOfflinePage(u(p)), false, p);
    }
    assert.equal(isOfflinePage(new URL("https://outro.test/dashboard")), false);
  });

  test("canStorePage recusa query string", () => {
    assert.equal(canStorePage(u("/vehicles/abc")), true);
    assert.equal(canStorePage(u("/vehicles/abc?tab=maintenance")), false);
    assert.equal(canStorePage(u("/login")), false);
  });
});

describe("sw.js — parseWarmUrls", () => {
  const { fn } = loadSw();
  const parse = fn<(urls: unknown) => URL[]>("parseWarmUrls");
  // Array.from: o array vem de outro realm (vm) e o deepEqual estrito compara o protótipo.
  const paths = (urls: unknown) => Array.from(parse(urls), (x) => x.pathname);

  test("aceita só mesma origem, allowlist, sem query nem hash, sem repetir", () => {
    assert.deepEqual(
      paths([
        "/dashboard",
        "/vehicles/a",
        "/vehicles/a",
        `${ORIGIN}/vehicles/a/refuel/new`,
        "/vehicles/a?x=1",
        "/vehicles/a#h",
        "https://outro.test/dashboard",
        "/login",
        42,
        null,
      ]),
      ["/dashboard", "/vehicles/a", "/vehicles/a/refuel/new"]
    );
  });

  test("não-array vira lista vazia e o tamanho é limitado", () => {
    assert.deepEqual(paths("nope"), []);
    const many = Array.from({ length: 500 }, (_, i) => `/vehicles/v${i}`);
    assert.equal(parse(many).length, 300);
  });
});

describe("sw.js — assets referenciados no HTML", () => {
  const { fn } = loadSw();
  const re = fn<RegExp>("STATIC_ASSET_IN_HTML");

  test("pega os caminhos de <script>/<link> e do payload escapado de self.__next_f", () => {
    const html =
      '<link rel="stylesheet" href="/_next/static/css/app.css"/>' +
      "<script src='/_next/static/chunks/main-abc.js' async></script>" +
      '<script>self.__next_f.push([1,"2:I[\\"/_next/static/chunks/page-123.js\\",\\"default\\"]\\n"])</script>' +
      "<style>url(/_next/static/media/font.woff2)</style>";
    assert.deepEqual([...new Set(html.match(re))], [
      "/_next/static/css/app.css",
      "/_next/static/chunks/main-abc.js",
      "/_next/static/chunks/page-123.js",
      "/_next/static/media/font.woff2",
    ]);
  });
});

// Navegação: rede primeiro; com página guardada, a rede tem 4 s antes de o
// cache responder, e a resposta tardia ainda atualiza o cache.
describe("sw.js — navigationHandler", () => {
  const navEvent = (path: string) => {
    const waits: Promise<unknown>[] = [];
    return {
      waits,
      event: {
        request: { url: `${ORIGIN}${path}`, mode: "navigate" },
        waitUntil: (p: Promise<unknown>) => void waits.push(p),
      },
    };
  };
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const deferred = () => {
    let resolve!: (r: Response) => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<Response>((a, b) => ((resolve = a), (reject = b)));
    return { promise, resolve, reject };
  };
  const PAGE = `${ORIGIN}/vehicles/a/refuel/new`;

  test("rede lenta com página guardada: serve o cache ao fim de 4000 ms e a resposta tardia atualiza o cache", async () => {
    const net = deferred();
    const { fn, timers, stores } = loadSw({
      fetch: () => net.promise,
      pages: { [PAGE]: new Response("cached") },
    });
    const { event, waits } = navEvent("/vehicles/a/refuel/new");
    const out: { served?: Response } = {};
    const served = (): Response | undefined => out.served;
    fn<(e: unknown) => Promise<Response>>("navigationHandler")(event).then((r) => (out.served = r));
    await tick();
    assert.equal(served(), undefined);
    const t = timers.find((x) => x.ms === 4000);
    assert.ok(t, `timer de 4000 ms (timers: ${JSON.stringify(timers.map((x) => x.ms))})`);
    t.fn();
    await tick();
    assert.equal(await served()?.text(), "cached");

    // A rede responde depois: mantida viva por waitUntil, grava a página nova.
    net.resolve(new Response("fresh", { status: 200 }));
    await Promise.all(waits);
    assert.equal(await stores["gasolinha-pages-v2"].get(PAGE)?.text(), "fresh");
  });

  test("rede que responde dentro do prazo: serve a rede, não o cache", async () => {
    const { fn, stores } = loadSw({
      fetch: async () => new Response("fresh", { status: 200 }),
      pages: { [PAGE]: new Response("cached") },
    });
    const { event, waits } = navEvent("/vehicles/a/refuel/new");
    const res = await fn<(e: unknown) => Promise<Response>>("navigationHandler")(event);
    assert.equal(await res.text(), "fresh");
    await Promise.all(waits);
    assert.equal(await stores["gasolinha-pages-v2"].get(PAGE)?.text(), "fresh");
  });

  test("rede que falha com página guardada: serve o cache sem esperar o prazo", async () => {
    const { fn } = loadSw({
      fetch: async () => {
        throw new TypeError("Failed to fetch");
      },
      pages: { [PAGE]: new Response("cached") },
    });
    const { event } = navEvent("/vehicles/a/refuel/new");
    const res = await fn<(e: unknown) => Promise<Response>>("navigationHandler")(event);
    assert.equal(await res.text(), "cached");
  });

  test("sem página guardada: espera a rede, sem timer de 4 s", async () => {
    const net = deferred();
    const { fn, timers } = loadSw({ fetch: () => net.promise });
    const { event } = navEvent("/vehicles/a/refuel/new");
    const out: { served?: Response } = {};
    const served = (): Response | undefined => out.served;
    fn<(e: unknown) => Promise<Response>>("navigationHandler")(event).then((r) => (out.served = r));
    await tick();
    assert.equal(timers.some((x) => x.ms === 4000), false);
    assert.equal(served(), undefined);
    net.resolve(new Response("fresh", { status: 200 }));
    await tick();
    await tick();
    assert.equal(await served()?.text(), "fresh");
  });

  test("sem página guardada e sem rede: /offline", async () => {
    const { fn } = loadSw({
      fetch: async () => {
        throw new TypeError("Failed to fetch");
      },
    });
    const { event } = navEvent("/vehicles/a/refuel/new");
    const res = await fn<(e: unknown) => Promise<Response>>("navigationHandler")(event);
    assert.equal(await res.text(), "offline page");
  });

  test("rota fora da allowlist não usa o cache de páginas nem o timer", async () => {
    const net = deferred();
    const { fn, timers } = loadSw({
      fetch: () => net.promise,
      pages: { [`${ORIGIN}/account`]: new Response("nunca") },
    });
    const { event } = navEvent("/account");
    const p = fn<(e: unknown) => Promise<Response>>("navigationHandler")(event);
    await tick();
    assert.equal(timers.some((x) => x.ms === 4000), false);
    net.resolve(new Response("account", { status: 200 }));
    assert.equal(await (await p).text(), "account");
  });
});
