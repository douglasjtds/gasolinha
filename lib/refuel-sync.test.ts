import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  orderForSync,
  latestKnownOdometer,
  offlineLimitReached,
  decideBeforeInsert,
  buildInsertRow,
  classifyInsertResult,
  mergeForDisplay,
  type PendingRefuel,
} from "@/lib/refuel-sync";
import { getAvgConsumption } from "@/lib/refuel-calculations";

function pending(overrides: Partial<PendingRefuel> = {}): PendingRefuel {
  return {
    id: "p1",
    user_id: "u1",
    vehicle_id: "A",
    odometer: 10_500,
    liters: 40,
    total_cost: 240,
    fuel_type: "gasoline",
    notes: null,
    date: "2026-11-10",
    created_at: "2026-11-10T12:00:00.000Z",
    status: "pending",
    error: null,
    ...overrides,
  };
}

describe("orderForSync", () => {
  test("descarta itens de outro usuário e rejeitados", () => {
    const itens = [
      pending({ id: "a" }),
      pending({ id: "b", user_id: "u2" }),
      pending({ id: "c", status: "rejected", error: "unknown" }),
    ];

    assert.deepEqual(
      orderForSync(itens, "u1").map((i) => i.id),
      ["a"]
    );
  });

  test("ordena por veículo e depois por hodômetro crescente", () => {
    const itens = [
      pending({ id: "x", odometer: 12_000 }),
      pending({ id: "y", odometer: 11_500 }),
    ];

    assert.deepEqual(
      orderForSync(itens, "u1").map((i) => i.odometer),
      [11_500, 12_000]
    );
  });

  test("agrupa por veículo antes de ordenar o hodômetro", () => {
    const itens = [
      pending({ id: "b2", vehicle_id: "B", odometer: 100 }),
      pending({ id: "a2", vehicle_id: "A", odometer: 300 }),
      pending({ id: "a1", vehicle_id: "A", odometer: 200 }),
    ];

    assert.deepEqual(
      orderForSync(itens, "u1").map((i) => i.id),
      ["a1", "a2", "b2"]
    );
  });
});

describe("latestKnownOdometer", () => {
  test("considera o maior entre servidor e pendentes do veículo", () => {
    const itens = [
      pending({ odometer: 10_900, vehicle_id: "A" }),
      pending({ id: "p2", odometer: 20_000, vehicle_id: "B" }),
    ];

    assert.equal(latestKnownOdometer([10_000, 10_400], itens, "A"), 10_900);
  });

  test("sem nada conhecido, retorna null", () => {
    assert.equal(latestKnownOdometer([], [], "A"), null);
  });

  test("ignora pendentes rejeitados", () => {
    const itens = [pending({ odometer: 99_999, status: "rejected", error: "unknown" })];

    assert.equal(latestKnownOdometer([10_000], itens, "A"), 10_000);
  });
});

describe("offlineLimitReached", () => {
  test("free com 4 no servidor e 1 pendente atinge o limite", () => {
    assert.equal(offlineLimitReached({ plan: "free", plan_expires_at: null }, 4, 1), true);
  });

  test("free com 4 no servidor e nenhum pendente não atinge", () => {
    assert.equal(offlineLimitReached({ plan: "free", plan_expires_at: null }, 4, 0), false);
  });

  test("plano vencido vale como free", () => {
    assert.equal(
      offlineLimitReached({ plan: "basic", plan_expires_at: "2000-01-01T00:00:00Z" }, 6, 0),
      true
    );
  });

  test("plano ilimitado nunca atinge o limite", () => {
    assert.equal(offlineLimitReached({ plan: "pro", plan_expires_at: null }, 500, 0), false);
  });
});

describe("decideBeforeInsert", () => {
  test("hodômetro maior que o anterior pode inserir", () => {
    assert.equal(decideBeforeInsert(pending({ odometer: 10_500 }), 10_400), "insert");
  });

  test("hodômetro igual ao anterior é conflito", () => {
    assert.equal(
      decideBeforeInsert(pending({ odometer: 10_500 }), 10_500),
      "odometer_conflict"
    );
  });

  test("sem anterior, pode inserir", () => {
    assert.equal(decideBeforeInsert(pending(), null), "insert");
  });
});

describe("buildInsertRow", () => {
  test("inclui id e campos derivados, sem campos da fila", () => {
    const item = pending({ id: "abc", odometer: 10_400, liters: 40, total_cost: 240 });
    const row = buildInsertRow(item, 10_000);

    assert.equal(row.id, "abc");
    assert.equal(row.km_driven, 400);
    assert.equal(row.km_per_liter, 10);
    assert.equal(row.price_per_liter, 6);
    assert.equal("status" in row, false);
    assert.equal("error" in row, false);
    assert.equal("created_at" in row, false);
  });
});

describe("classifyInsertResult", () => {
  test("201 sem erro é ok", () => {
    assert.equal(classifyInsertResult({ status: 201, error: null }), "ok");
  });

  test("código 23505 é duplicado", () => {
    assert.equal(
      classifyInsertResult({ status: 409, error: { code: "23505", message: "dup" } }),
      "duplicate"
    );
  });

  test("mensagem refuel_limit_reached é limite", () => {
    assert.equal(
      classifyInsertResult({
        status: 400,
        error: { code: "P0001", message: "refuel_limit_reached" },
      }),
      "limit"
    );
  });

  test("status 0 é rede", () => {
    assert.equal(
      classifyInsertResult({ status: 0, error: { message: "Failed to fetch" } }),
      "network"
    );
  });

  test("erro 4xx de verdade (constraint, RLS) é other", () => {
    assert.equal(
      classifyInsertResult({ status: 400, error: { code: "23514", message: "check" } }),
      "other"
    );
    assert.equal(
      classifyInsertResult({
        status: 403,
        error: { code: "42501", message: "new row violates row-level security policy" },
      }),
      "other"
    );
  });

  test("5xx, 429 e 401 são transitórios", () => {
    for (const status of [500, 502, 503, 504, 429, 401]) {
      assert.equal(
        classifyInsertResult({ status, error: { code: "XX000", message: "boom" } }),
        "transient",
        `status ${status}`
      );
    }
  });

  test("403 por JWT vencido é transitório", () => {
    assert.equal(
      classifyInsertResult({ status: 403, error: { code: "PGRST303", message: "JWT expired" } }),
      "transient"
    );
    assert.equal(
      classifyInsertResult({ status: 403, error: { code: "", message: "JWT expired" } }),
      "transient"
    );
  });

  test("abort por timeout (status 0) é rede", () => {
    assert.equal(
      classifyInsertResult({
        status: 0,
        error: { code: "", message: "TimeoutError: The operation was aborted due to timeout" },
      }),
      "network"
    );
  });
});

describe("mergeForDisplay", () => {
  const server = [
    {
      id: "s1",
      vehicle_id: "A",
      odometer: 10_000,
      date: "2026-11-01",
      created_at: "2026-11-01T10:00:00Z",
      fuel_type: "gasoline",
      km_per_liter: null,
    },
  ];

  test("calcula km dos pendentes em cadeia crescente e ordena do mais recente", () => {
    const itens = [
      pending({ id: "p2", odometer: 10_800, date: "2026-11-03", created_at: "2026-11-03T10:00:00Z" }),
      pending({ id: "p1", odometer: 10_400, date: "2026-11-02", created_at: "2026-11-02T10:00:00Z" }),
    ];

    const resultado = mergeForDisplay(server, itens, "A");

    assert.deepEqual(
      resultado.map((r) => r.id),
      ["p2", "p1", "s1"]
    );
    assert.equal(resultado[0].km_per_liter, 10);
    assert.equal(resultado[1].km_per_liter, 10);
    assert.equal(resultado[0].pendingStatus, "pending");
    assert.equal(resultado[2].pendingStatus, undefined);
  });

  test("ignora pendentes de outro veículo", () => {
    const itens = [pending({ id: "o", vehicle_id: "B" })];

    assert.deepEqual(
      mergeForDisplay(server, itens, "A").map((r) => r.id),
      ["s1"]
    );
  });

  test("GNV pendente mantém o combustível e não entra na média de km/L", () => {
    const itens = [
      pending({ id: "g", fuel_type: "cng", odometer: 10_400, date: "2026-11-02" }),
    ];

    const resultado = mergeForDisplay(server, itens, "A");
    const gnv = resultado.find((r) => r.id === "g");
    const media = getAvgConsumption(
      resultado as { fuel_type: string; km_per_liter: number | null }[]
    );

    assert.equal(gnv?.fuel_type, "cng");
    assert.equal(media.perCubicMeter, 10);
    assert.equal(media.perLiter, null);
  });

  test("rejeitado aparece com pendingStatus rejected, sem km e fora da cadeia", () => {
    const itens = [
      pending({
        id: "r",
        odometer: 10_400,
        date: "2026-11-02",
        status: "rejected",
        error: "odometer_conflict",
      }),
      pending({ id: "p", odometer: 10_800, date: "2026-11-03" }),
    ];

    const resultado = mergeForDisplay(server, itens, "A");
    const rejeitado = resultado.find((r) => r.id === "r");
    const pendente = resultado.find((r) => r.id === "p");

    assert.equal(rejeitado?.pendingStatus, "rejected");
    assert.equal(
      (rejeitado as { km_driven: number | null }).km_driven,
      null
    );
    assert.equal(rejeitado?.km_per_liter, null);
    // O pendente calcula o km a partir do servidor (10.000), não do rejeitado.
    assert.equal(pendente?.km_per_liter, 20);
  });

  test("pendente com hodômetro igual ou abaixo da base fica sem km e fora da cadeia", () => {
    const itens = [
      pending({ id: "baixo", odometer: 9_800, date: "2026-11-02" }),
      pending({ id: "igual", odometer: 10_000, date: "2026-11-03" }),
      pending({ id: "ok", odometer: 10_400, date: "2026-11-04" }),
    ];

    const resultado = mergeForDisplay(server, itens, "A");
    const baixo = resultado.find((r) => r.id === "baixo") as {
      km_driven: number | null;
      km_per_liter: number | null;
      pendingStatus?: string;
    };
    const igual = resultado.find((r) => r.id === "igual") as typeof baixo;
    const ok = resultado.find((r) => r.id === "ok");

    assert.equal(baixo.km_driven, null);
    assert.equal(baixo.km_per_liter, null);
    assert.equal(baixo.pendingStatus, "pending");
    assert.equal(igual.km_driven, null);
    assert.equal(igual.km_per_liter, null);
    // A base continua sendo o servidor (10.000): 400 km / 40 L.
    assert.equal(ok?.km_per_liter, 10);
    const media = getAvgConsumption(
      resultado as { fuel_type: string; km_per_liter: number | null }[]
    );
    assert.equal(media.perLiter, 10);
  });

  test("descarta o pendente cujo id já está entre as linhas do servidor", () => {
    const itens = [pending({ id: "s1" }), pending({ id: "novo", odometer: 10_400 })];

    assert.deepEqual(
      mergeForDisplay(server, itens, "A").map((r) => r.id),
      ["novo", "s1"]
    );
  });
});
