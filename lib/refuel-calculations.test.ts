import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  calculateDerivedFields,
  getRecalculationAfterDelete,
  getAvgMonthlySpending,
  getAvgConsumption,
  getSelectionSummary,
} from "@/lib/refuel-calculations";

function refuel(id: string, odometer: number, liters = 40, total_cost = 240) {
  return { id, odometer, liters, total_cost };
}

describe("calculateDerivedFields", () => {
  test("sem abastecimento anterior, só o preço por litro é calculado", () => {
    const resultado = calculateDerivedFields(refuel("a", 10_000, 50, 300), null);

    assert.deepEqual(resultado, {
      km_driven: null,
      km_per_liter: null,
      price_per_liter: 6,
    });
  });

  test("com anterior, calcula km rodados e km/L", () => {
    const resultado = calculateDerivedFields(
      refuel("b", 10_400, 40, 280),
      { odometer: 10_000 }
    );

    assert.equal(resultado.km_driven, 400);
    assert.equal(resultado.km_per_liter, 10);
    assert.equal(resultado.price_per_liter, 7);
  });
});

describe("getRecalculationAfterDelete", () => {
  // Array ordenado por data DESC: índice 0 é o mais recente, o último é a base.
  const refuels = [
    refuel("c", 10_900, 45), // mais recente
    refuel("b", 10_400, 40),
    refuel("a", 10_000, 50), // base
  ];

  test("apagar o mais recente não exige recálculo", () => {
    assert.equal(getRecalculationAfterDelete(refuels, 0), null);
  });

  test("apagar o do meio religa o vizinho ao novo predecessor", () => {
    const resultado = getRecalculationAfterDelete(refuels, 1);

    // "c" passa a medir contra "a": 10.900 - 10.000 = 900 km em 45 L.
    assert.deepEqual(resultado, {
      refuelId: "c",
      updates: { km_driven: 900, km_per_liter: 20 },
    });
  });

  test("apagar a base transforma o vizinho na nova base", () => {
    const resultado = getRecalculationAfterDelete(refuels, 2);

    assert.deepEqual(resultado, {
      refuelId: "b",
      updates: { km_driven: null, km_per_liter: null },
    });
  });

  test("com apenas dois registros, apagar a base zera o que sobrou", () => {
    const resultado = getRecalculationAfterDelete(refuels.slice(1), 1);

    assert.deepEqual(resultado, {
      refuelId: "b",
      updates: { km_driven: null, km_per_liter: null },
    });
  });
});

describe("getAvgMonthlySpending", () => {
  test("lista vazia não divide por zero", () => {
    assert.deepEqual(getAvgMonthlySpending([]), { value: 0, monthsCount: 0 });
  });

  test("tudo no mesmo mês conta um mês só", () => {
    const resultado = getAvgMonthlySpending([
      { date: "2026-03-02", total_cost: 100 },
      { date: "2026-03-28", total_cost: 200 },
    ]);

    assert.deepEqual(resultado, { value: 300, monthsCount: 1 });
  });

  test("divide pela quantidade de meses distintos, não pela de registros", () => {
    const resultado = getAvgMonthlySpending([
      { date: "2026-01-10", total_cost: 100 },
      { date: "2026-01-20", total_cost: 100 },
      { date: "2026-02-10", total_cost: 200 },
    ]);

    assert.deepEqual(resultado, { value: 200, monthsCount: 2 });
  });

  test("aceita total_cost como string (é o que o Postgres devolve em numeric)", () => {
    const resultado = getAvgMonthlySpending([
      { date: "2026-01-10", total_cost: "150.50" },
      { date: "2026-02-10", total_cost: "49.50" },
    ]);

    assert.deepEqual(resultado, { value: 100, monthsCount: 2 });
  });
});

describe("getAvgConsumption", () => {
  test("separa a média de líquidos da média de GNV", () => {
    const resultado = getAvgConsumption([
      { fuel_type: "gasoline", km_per_liter: 10 },
      { fuel_type: "ethanol", km_per_liter: "8" },
      { fuel_type: "cng", km_per_liter: 13 },
      { fuel_type: "cng", km_per_liter: 15 },
      { fuel_type: "gasoline", km_per_liter: null },
    ]);
    assert.deepEqual(resultado, { perLiter: 9, perCubicMeter: 14 });
  });

  test("só GNV deixa a média por litro nula", () => {
    assert.deepEqual(
      getAvgConsumption([{ fuel_type: "cng", km_per_liter: 12 }]),
      { perLiter: null, perCubicMeter: 12 }
    );
  });

  test("sem km/L calculado, as duas médias são nulas", () => {
    assert.deepEqual(
      getAvgConsumption([{ fuel_type: "gasoline", km_per_liter: null }]),
      { perLiter: null, perCubicMeter: null }
    );
  });
});

describe("getSelectionSummary", () => {
  function sel(
    date: string,
    liters: number | string,
    total_cost: number | string,
    km_driven: number | string | null,
    fuel_type = "gasoline"
  ) {
    return { date, liters, total_cost, km_driven, fuel_type };
  }

  test("só líquidos: consumo é km ÷ litros, não média dos km/L", () => {
    const r = getSelectionSummary([
      sel("2026-10-12", 10, 60, 150),
      sel("2026-10-13", 40, 240, 400),
    ]);
    assert.equal(r.count, 2);
    assert.equal(r.totalCost, 300);
    assert.equal(r.kmDriven, 550);
    assert.equal(r.consumption.perLiter, 11);
    assert.equal(r.consumption.perCubicMeter, null);
    assert.deepEqual(r.liquid, { quantity: 50, avgPrice: 6 });
    assert.equal(r.gas, null);
    assert.equal(r.costPerKm, 300 / 550);
  });

  test("registro Base entra no gasto e nos litros, mas não nos km nem no consumo", () => {
    const r = getSelectionSummary([
      sel("2026-10-12", 30, 180, null),
      sel("2026-10-13", 20, 120, 300),
    ]);
    assert.equal(r.totalCost, 300);
    assert.equal(r.kmDriven, 300);
    assert.equal(r.consumption.perLiter, 15);
    assert.deepEqual(r.liquid, { quantity: 50, avgPrice: 6 });
    assert.equal(r.costPerKm, 120 / 300);
  });

  test("GNV fica em unidade separada e não se mistura com líquidos", () => {
    const r = getSelectionSummary([
      sel("2026-10-12", 40, 240, 400),
      sel("2026-10-13", 10, 50, 130, "cng"),
    ]);
    assert.equal(r.consumption.perLiter, 10);
    assert.equal(r.consumption.perCubicMeter, 13);
    assert.deepEqual(r.liquid, { quantity: 40, avgPrice: 6 });
    assert.deepEqual(r.gas, { quantity: 10, avgPrice: 5 });
    assert.equal(r.kmDriven, 530);
  });

  test("só registros Base: km, consumo e custo por km ficam nulos", () => {
    const r = getSelectionSummary([sel("2026-10-12", 30, 180, null)]);
    assert.equal(r.kmDriven, null);
    assert.deepEqual(r.consumption, { perLiter: null, perCubicMeter: null });
    assert.equal(r.costPerKm, null);
    assert.equal(r.totalCost, 180);
  });

  test("período vai da menor à maior data, em qualquer ordem, e aceita strings", () => {
    const r = getSelectionSummary([
      sel("2026-10-19", "32.5", "190.10", "420"),
      sel("2026-10-12", 10, 60, 150),
      sel("2026-10-15", 20, 120, 260),
    ]);
    assert.equal(r.firstDate, "2026-10-12");
    assert.equal(r.lastDate, "2026-10-19");
    assert.equal(r.kmDriven, 830);
    assert.equal(r.liquid?.quantity, 62.5);
  });

  test("km_driven ausente (undefined) conta como Base, sem virar NaN", () => {
    const r = getSelectionSummary([
      { date: "2026-10-12", fuel_type: "gasoline", liters: 30, total_cost: 180 },
      sel("2026-10-13", 20, 120, 300),
    ]);
    assert.equal(r.kmDriven, 300);
    assert.equal(r.consumption.perLiter, 15);
    assert.equal(r.costPerKm, 120 / 300);
  });
});
