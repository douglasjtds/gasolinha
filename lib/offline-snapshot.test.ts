import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { snapshotFromCaches, vehicleFromDashboardCache } from "@/lib/offline-snapshot";

const veiculo = {
  id: "v1",
  model: "Argo 1.0",
  nickname: "Foguete",
  type: "car",
  fuel_types: ["gasoline", "ethanol"],
};

describe("snapshotFromCaches", () => {
  test("usa o cache do veículo quando existe", () => {
    const snap = snapshotFromCaches(
      {
        data: {
          vehicle: veiculo,
          refuels: [{ odometer: 10400 }, { odometer: 10000 }],
        },
      },
      null,
      "v1"
    );
    assert.deepEqual(snap?.vehicle, veiculo);
    assert.deepEqual(snap?.serverOdometers, [10400, 10000]);
    assert.equal(snap?.serverCount, 2);
  });

  test("sem cache do veículo, acha o veículo no cache do dashboard", () => {
    const snap = snapshotFromCaches(
      null,
      {
        data: [
          { ...veiculo, id: "outro", refuels: [] },
          { ...veiculo, refuels: [{ odometer: 500 }] },
        ],
      },
      "v1"
    );
    assert.equal(snap?.vehicle.id, "v1");
    assert.deepEqual(snap?.serverOdometers, [500]);
    assert.equal(snap?.serverCount, 1);
  });

  test("id ausente nos dois caches devolve null", () => {
    assert.equal(
      snapshotFromCaches(
        { data: { vehicle: { ...veiculo, id: "x" }, refuels: [] } },
        { data: [{ ...veiculo, id: "y", refuels: [] }] },
        "v1"
      ),
      null
    );
    assert.equal(snapshotFromCaches(null, null, "v1"), null);
  });

  test("serverCount é o número de refuels", () => {
    const snap = snapshotFromCaches(
      null,
      { data: [{ ...veiculo, refuels: [{ odometer: 1 }, { odometer: 2 }, { odometer: 3 }] }] },
      "v1"
    );
    assert.equal(snap?.serverCount, 3);
  });
});

describe("vehicleFromDashboardCache", () => {
  test("acha o veículo, separa os refuels e ordena como a tela (data, criação desc)", () => {
    const r = vehicleFromDashboardCache(
      {
        data: [
          { ...veiculo, id: "outro", refuels: [{ id: "x" }] },
          {
            ...veiculo,
            refuels: [
              { id: "a", date: "2026-01-01", created_at: "2026-01-01T10:00:00+00:00" },
              { id: "c", date: "2026-02-01", created_at: "2026-02-01T08:00:00+00:00" },
              { id: "b", date: "2026-02-01", created_at: "2026-02-01T09:00:00+00:00" },
            ],
          },
        ],
      },
      "v1"
    );
    assert.deepEqual(r?.vehicle, veiculo);
    assert.deepEqual(r?.refuels.map((x) => x.id), ["b", "c", "a"]);
  });

  test("sem refuels embutidos devolve lista vazia", () => {
    assert.deepEqual(vehicleFromDashboardCache({ data: [veiculo] }, "v1")?.refuels, []);
  });

  test("veículo ausente ou cache inválido devolve null", () => {
    assert.equal(vehicleFromDashboardCache({ data: [{ ...veiculo, id: "y" }] }, "v1"), null);
    assert.equal(vehicleFromDashboardCache(null, "v1"), null);
    assert.equal(vehicleFromDashboardCache({ data: { vehicle: veiculo } }, "v1"), null);
  });
});
