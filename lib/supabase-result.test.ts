import { afterEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  LAST_USER_KEY,
  LoadError,
  getCurrentUserOrOffline,
} from "@/lib/supabase-result";

// localStorage de mentira em `window`, que é o que lib/offline-cache.ts lê.
function fakeWindow(entries: Record<string, unknown> = {}) {
  const map = new Map<string, string>(
    Object.entries(entries).map(([k, v]) => [k, JSON.stringify({ data: v, cachedAt: 1 })])
  );
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
    },
  };
  return map;
}

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

const never = { auth: { getUser: () => new Promise<never>(() => {}) } };

describe("getCurrentUserOrOffline", () => {
  test("getUser que não responde no prazo cai na identidade guardada", async () => {
    fakeWindow({ [LAST_USER_KEY]: "u1" });
    const started = Date.now();
    const user = await getCurrentUserOrOffline(never, { timeoutMs: 30 });
    assert.deepEqual(user, { id: "u1", offline: true });
    assert.ok(Date.now() - started < 1000);
  });

  test("getUser que não responde, sem identidade guardada, lança LoadError", async () => {
    fakeWindow();
    await assert.rejects(getCurrentUserOrOffline(never, { timeoutMs: 30 }), LoadError);
  });

  test("o prazo padrão é 5 s", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    fakeWindow({ [LAST_USER_KEY]: "u1" });
    let settled = false;
    const p = getCurrentUserOrOffline(never).then((u) => {
      settled = true;
      return u;
    });
    t.mock.timers.tick(4999);
    await Promise.resolve();
    assert.equal(settled, false);
    t.mock.timers.tick(1);
    assert.deepEqual(await p, { id: "u1", offline: true });
  });

  test("resposta dentro do prazo segue online e guarda a identidade", async () => {
    const store = fakeWindow();
    const ok = {
      auth: {
        getUser: async () => ({ data: { user: { id: "u2" } as never }, error: null }),
      },
    };
    assert.deepEqual(await getCurrentUserOrOffline(ok, { timeoutMs: 30 }), {
      id: "u2",
      offline: false,
    });
    assert.equal(JSON.parse(store.get(LAST_USER_KEY)!).data, "u2");
  });

  test("deslogado de verdade continua null", async () => {
    fakeWindow({ [LAST_USER_KEY]: "u1" });
    const out = { auth: { getUser: async () => ({ data: { user: null }, error: null }) } };
    assert.equal(await getCurrentUserOrOffline(out, { timeoutMs: 30 }), null);
  });
});
