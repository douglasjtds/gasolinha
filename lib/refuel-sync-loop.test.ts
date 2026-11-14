import { test, describe } from "node:test";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  MAX_TRANSIENT_ATTEMPTS,
  createSingleFlight,
  runSync,
  type OutboxOps,
  type SyncResult,
} from "@/lib/refuel-sync-loop";
import type { PendingRefuel } from "@/lib/refuel-sync";

const U = "u1";
const item = (id: string, odometer: number): PendingRefuel => ({
  id,
  user_id: U,
  vehicle_id: "v1",
  odometer,
  liters: 40,
  total_cost: 240,
  fuel_type: "gasoline",
  notes: null,
  date: "2026-01-01",
  created_at: "2026-01-01T00:00:00Z",
  status: "pending",
  error: null,
});

type Res = { status: number; data?: unknown; error: { code?: string; message?: string } | null };
const ok = (data: unknown = []): Res => ({ status: 200, data, error: null });

// Fila de respostas por tipo de chamada: "prev" (maior hodômetro), "exists" (por id), "insert".
// Cada consulta é "thenable" como o builder do PostgREST e registra o AbortSignal.
function fake(script: { prev?: Res[]; exists?: Res[]; insert?: Res[] }) {
  const calls: string[] = [];
  const signals: Record<string, unknown[]> = { prev: [], exists: [], insert: [] };
  const inserted: Record<string, unknown>[] = [];
  const next = (k: "prev" | "exists" | "insert") => {
    calls.push(k);
    const r = script[k]?.shift();
    if (!r) throw new Error(`resposta ${k} não esperada`);
    return r;
  };
  const query = (kind: "prev" | "exists" | "insert") => {
    const chain: Record<string, unknown> = {
      eq: () => chain,
      neq: () => chain,
      order: () => chain,
      limit: () => chain,
      abortSignal: (s: unknown) => {
        signals[kind].push(s);
        return chain;
      },
      then: (ok: (r: Res) => unknown, fail: (e: unknown) => unknown) => {
        try {
          return Promise.resolve(next(kind)).then(ok, fail);
        } catch (e) {
          return Promise.reject(e).then(ok, fail);
        }
      },
    };
    return chain;
  };
  const supabase = {
    from: () => ({
      select: (cols: string) => query(cols === "odometer" ? "prev" : "exists"),
      insert: (row: Record<string, unknown>) => {
        inserted.push(row);
        return query("insert");
      },
    }),
  } as unknown as SupabaseClient;
  return { supabase, calls, signals, inserted };
}

function ops(items: PendingRefuel[]) {
  const removed: string[] = [];
  const rejected: [string, PendingRefuel["error"]][] = [];
  const attempts: Record<string, number> = {};
  const o: OutboxOps = {
    listPending: async () => items,
    removePending: async (id) => void removed.push(id),
    markRejected: async (id, e) => void rejected.push([id, e]),
    noteTransientFailure: async (id) => {
      attempts[id] = (attempts[id] ?? 0) + 1;
      return attempts[id];
    },
  };
  return { o, removed, rejected, attempts };
}

describe("runSync", () => {
  test("erro não-rede na consulta do anterior para tudo e não toca nos demais", async () => {
    const { supabase, calls } = fake({
      prev: [{ status: 500, error: { message: "boom" } }],
    });
    const { o, removed, rejected } = ops([item("a", 100), item("b", 200)]);
    const r = await runSync(supabase, U, o);
    assert.equal(r.stoppedByNetwork, true);
    assert.deepEqual(r, { synced: 0, rejected: 0, stoppedByNetwork: true });
    assert.deepEqual(calls, ["prev"]);
    assert.deepEqual(removed, []);
    assert.deepEqual(rejected, []);
  });

  test("conflito com a linha já no servidor remove o item como sincronizado", async () => {
    const { supabase } = fake({
      prev: [ok([{ odometer: 500 }])],
      exists: [ok([{ id: "a" }])],
    });
    const { o, removed, rejected } = ops([item("a", 100)]);
    const r = await runSync(supabase, U, o);
    assert.deepEqual(r, { synced: 1, rejected: 0, stoppedByNetwork: false });
    assert.deepEqual(removed, ["a"]);
    assert.deepEqual(rejected, []);
  });

  test("conflito sem a linha no servidor rejeita com odometer_conflict", async () => {
    const { supabase } = fake({ prev: [ok([{ odometer: 500 }])], exists: [ok([])] });
    const { o, removed, rejected } = ops([item("a", 100)]);
    const r = await runSync(supabase, U, o);
    assert.deepEqual(r, { synced: 0, rejected: 1, stoppedByNetwork: false });
    assert.deepEqual(rejected, [["a", "odometer_conflict"]]);
    assert.deepEqual(removed, []);
  });

  test("falha na checagem de existência para a execução", async () => {
    const { supabase } = fake({
      prev: [ok([{ odometer: 500 }])],
      exists: [{ status: 0, error: { message: "network" } }],
    });
    const { o, removed, rejected } = ops([item("a", 100), item("b", 200)]);
    const r = await runSync(supabase, U, o);
    assert.equal(r.stoppedByNetwork, true);
    assert.deepEqual([removed, rejected], [[], []]);
  });

  test("duplicate (23505) remove o item", async () => {
    const { supabase, calls } = fake({
      prev: [ok([])],
      insert: [{ status: 409, error: { code: "23505", message: "dup" } }],
    });
    const { o, removed } = ops([item("a", 100)]);
    const r = await runSync(supabase, U, o);
    assert.deepEqual(r, { synced: 1, rejected: 0, stoppedByNetwork: false });
    assert.deepEqual(removed, ["a"]);
    assert.deepEqual(calls, ["prev", "insert"]);
  });

  test("toda consulta leva um AbortSignal (timeout)", async () => {
    const { supabase, signals } = fake({
      prev: [ok([]), ok([{ odometer: 500 }])],
      insert: [{ status: 201, error: null }],
      exists: [ok([])],
    });
    const { o } = ops([item("a", 100), item("b", 200)]);
    await runSync(supabase, U, o);
    // a: prev + insert; b: prev (conflito com 500) + exists.
    assert.equal(signals.prev.length, 2);
    assert.equal(signals.insert.length, 1);
    assert.equal(signals.exists.length, 1);
    for (const s of [...signals.prev, ...signals.insert, ...signals.exists]) {
      assert.ok(s instanceof AbortSignal);
    }
  });

  test("timeout (status 0) na consulta do anterior para a execução e mantém pendente", async () => {
    const { supabase, calls } = fake({
      prev: [
        {
          status: 0,
          error: { code: "", message: "TimeoutError: The operation was aborted due to timeout" },
        },
      ],
    });
    const { o, removed, rejected } = ops([item("a", 100), item("b", 200)]);
    const r = await runSync(supabase, U, o);
    assert.deepEqual(r, { synced: 0, rejected: 0, stoppedByNetwork: true });
    assert.deepEqual(calls, ["prev"]);
    assert.deepEqual([removed, rejected], [[], []]);
  });

  test("insert com erro transitório (5xx) para a execução e mantém pendente", async () => {
    const { supabase, calls } = fake({
      prev: [ok([])],
      insert: [{ status: 503, error: { message: "Service Unavailable" } }],
    });
    const { o, removed, rejected } = ops([item("a", 100), item("b", 200)]);
    const r = await runSync(supabase, U, o);
    assert.deepEqual(r, { synced: 0, rejected: 0, stoppedByNetwork: true });
    assert.deepEqual(calls, ["prev", "insert"]);
    assert.deepEqual([removed, rejected], [[], []]);
  });

  test("erro transitório conta a tentativa do item; timeout de rede não conta", async () => {
    const t = fake({ prev: [ok([])], insert: [{ status: 503, error: { message: "x" } }] });
    const a = ops([item("a", 100)]);
    await runSync(t.supabase, U, a.o);
    assert.deepEqual(a.attempts, { a: 1 });

    const n = fake({ prev: [ok([])], insert: [{ status: 0, error: { message: "TimeoutError" } }] });
    const b = ops([item("a", 100)]);
    await runSync(n.supabase, U, b.o);
    assert.deepEqual(b.attempts, {});
  });

  test("na 5ª falha transitória seguida o item vira rejeitado (unknown) e a execução para", async () => {
    const o5 = ops([item("a", 100), item("b", 200)]);
    let last: SyncResult | undefined;
    for (let i = 1; i <= MAX_TRANSIENT_ATTEMPTS; i++) {
      const f = fake({
        prev: [ok([])],
        insert: [{ status: 500, error: { message: "Internal Server Error" } }],
        exists: [ok([])],
      });
      last = await runSync(f.supabase, U, o5.o);
      if (i < MAX_TRANSIENT_ATTEMPTS) assert.deepEqual(o5.rejected, []);
    }
    assert.equal(MAX_TRANSIENT_ATTEMPTS, 5);
    assert.deepEqual(o5.rejected, [["a", "unknown"]]);
    assert.deepEqual(last, { synced: 0, rejected: 1, stoppedByNetwork: true });
    assert.deepEqual(o5.removed, []);
  });

  test("no teto, se a linha já está no servidor o item sai como sincronizado", async () => {
    const o5 = ops([item("a", 100)]);
    o5.attempts.a = MAX_TRANSIENT_ATTEMPTS - 1;
    const f = fake({
      prev: [ok([])],
      insert: [{ status: 500, error: { message: "x" } }],
      exists: [ok([{ id: "a" }])],
    });
    const r = await runSync(f.supabase, U, o5.o);
    assert.deepEqual([o5.removed, o5.rejected], [["a"], []]);
    assert.equal(r.synced, 1);
  });

  test("insert com timeout para a execução e mantém pendente", async () => {
    const { supabase } = fake({
      prev: [ok([])],
      insert: [{ status: 0, error: { message: "TimeoutError: The operation was aborted due to timeout" } }],
    });
    const { o, removed, rejected } = ops([item("a", 100)]);
    const r = await runSync(supabase, U, o);
    assert.equal(r.stoppedByNetwork, true);
    assert.deepEqual([removed, rejected], [[], []]);
  });

  test("limite sem a linha no servidor rejeita com refuel_limit_reached", async () => {
    const { supabase, calls } = fake({
      prev: [ok([])],
      insert: [{ status: 400, error: { code: "P0001", message: "refuel_limit_reached" } }],
      exists: [ok([])],
    });
    const { o, removed, rejected } = ops([item("a", 100)]);
    const r = await runSync(supabase, U, o);
    assert.deepEqual(r, { synced: 0, rejected: 1, stoppedByNetwork: false });
    assert.deepEqual(rejected, [["a", "refuel_limit_reached"]]);
    assert.deepEqual(removed, []);
    assert.deepEqual(calls, ["prev", "insert", "exists"]);
  });

  test("limite com a linha já no servidor (reenvio do último permitido) conta como sincronizado", async () => {
    const { supabase } = fake({
      prev: [ok([])],
      insert: [{ status: 400, error: { code: "P0001", message: "refuel_limit_reached" } }],
      exists: [ok([{ id: "a" }])],
    });
    const { o, removed, rejected } = ops([item("a", 100)]);
    const r = await runSync(supabase, U, o);
    assert.deepEqual(r, { synced: 1, rejected: 0, stoppedByNetwork: false });
    assert.deepEqual(removed, ["a"]);
    assert.deepEqual(rejected, []);
  });

  test("outro erro 4xx checa a existência antes de rejeitar", async () => {
    const { supabase } = fake({
      prev: [ok([]), ok([])],
      insert: [
        { status: 400, error: { code: "23514", message: "check" } },
        { status: 400, error: { code: "23514", message: "check" } },
      ],
      exists: [ok([{ id: "a" }]), ok([])],
    });
    const items = [item("a", 100), { ...item("b", 200), vehicle_id: "v2" }];
    const { o, removed, rejected } = ops(items);
    const r = await runSync(supabase, U, o);
    assert.deepEqual(r, { synced: 1, rejected: 1, stoppedByNetwork: false });
    assert.deepEqual(removed, ["a"]);
    assert.deepEqual(rejected, [["b", "unknown"]]);
  });

  test("falha na checagem de existência depois do insert para a execução", async () => {
    const { supabase } = fake({
      prev: [ok([])],
      insert: [{ status: 400, error: { code: "P0001", message: "refuel_limit_reached" } }],
      exists: [{ status: 0, error: { message: "network" } }],
    });
    const { o, removed, rejected } = ops([item("a", 100), item("b", 200)]);
    const r = await runSync(supabase, U, o);
    assert.equal(r.stoppedByNetwork, true);
    assert.deepEqual([removed, rejected], [[], []]);
  });

  test("dois itens do mesmo veículo sobem em ordem de hodômetro, o km do segundo a partir do primeiro", async () => {
    const { supabase, inserted } = fake({
      prev: [ok([{ odometer: 1000 }]), ok([{ odometer: 1100 }])],
      insert: [
        { status: 201, error: null },
        { status: 201, error: null },
      ],
    });
    const { o, removed } = ops([item("b", 1500), item("a", 1100)]);
    const r = await runSync(supabase, U, o);
    assert.deepEqual(r, { synced: 2, rejected: 0, stoppedByNetwork: false });
    assert.deepEqual(removed, ["a", "b"]);
    assert.deepEqual(
      inserted.map((row) => [row.id, row.km_driven]),
      [
        ["a", 100],
        ["b", 400],
      ]
    );
  });
});

describe("createSingleFlight", () => {
  const res = (synced: number): SyncResult => ({ synced, rejected: 0, stoppedByNetwork: false });
  const deferred = () => {
    let resolve!: (r: SyncResult) => void;
    const promise = new Promise<SyncResult>((r) => (resolve = r));
    return { promise, resolve };
  };
  const sb = {} as SupabaseClient;

  test("chamada durante uma execução agenda mais uma e só resolve depois dela", async () => {
    const runs: ReturnType<typeof deferred>[] = [];
    const flight = createSingleFlight(() => {
      const d = deferred();
      runs.push(d);
      return d.promise;
    });

    const first = flight.sync(sb, U);
    assert.equal(flight.isActive(), true);
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(runs.length, 1);
    const second = flight.sync(sb, U);
    const third = flight.sync(sb, U);
    assert.equal(runs.length, 1);

    let secondDone = false;
    second.then(() => (secondDone = true));
    runs[0].resolve(res(1));
    await new Promise((r) => setTimeout(r, 0));
    // A execução extra começou, e quem chamou durante a primeira ainda espera.
    assert.equal(runs.length, 2);
    assert.equal(secondDone, false);
    assert.equal(flight.isActive(), true);

    runs[1].resolve(res(2));
    const results = await Promise.all([first, second, third]);
    for (const r of results) assert.deepEqual(r, res(3));
    assert.equal(runs.length, 2);
    assert.equal(flight.isActive(), false);
  });

  test("sem chamada no meio, uma execução só", async () => {
    let n = 0;
    const flight = createSingleFlight(async () => {
      n++;
      return res(1);
    });
    assert.deepEqual(await flight.sync(sb, U), res(1));
    assert.equal(n, 1);
    assert.equal(flight.isActive(), false);
  });

  test("avisa os inscritos ao começar e ao terminar", async () => {
    const flight = createSingleFlight(async () => res(0));
    const seen: boolean[] = [];
    const unsubscribe = flight.subscribe(() => seen.push(flight.isActive()));
    await flight.sync(sb, U);
    unsubscribe();
    await flight.sync(sb, U);
    assert.deepEqual(seen, [true, false]);
  });

  test("erro na execução libera para a próxima", async () => {
    let fail = true;
    const flight = createSingleFlight(async () => {
      if (fail) throw new Error("idb");
      return res(1);
    });
    await assert.rejects(flight.sync(sb, U));
    assert.equal(flight.isActive(), false);
    fail = false;
    assert.deepEqual(await flight.sync(sb, U), res(1));
  });
});
