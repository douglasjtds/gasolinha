import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  fuelLabel,
  fuelUnit,
  isFuelDisallowed,
  isGasFuel,
} from "@/lib/fuel-rules";

describe("fuel-rules", () => {
  test("GNV é gravado como cng e exibido como GNV", () => {
    assert.equal(fuelLabel("cng"), "GNV");
    assert.equal(fuelLabel("gasoline"), "Gasolina");
    assert.equal(fuelLabel("desconhecido"), "desconhecido");
  });

  test("GNV é medido em m³; os líquidos em litros", () => {
    assert.equal(fuelUnit("cng"), "m³");
    assert.equal(isGasFuel("cng"), true);
    for (const fuel of ["gasoline", "ethanol", "diesel"]) {
      assert.equal(fuelUnit(fuel), "L");
      assert.equal(isGasFuel(fuel), false);
    }
  });

  test("moto não aceita GNV; carro e caminhão aceitam", () => {
    assert.equal(isFuelDisallowed("motorcycle", "cng"), true);
    assert.equal(isFuelDisallowed("car", "cng"), false);
    assert.equal(isFuelDisallowed("truck", "cng"), false);
  });
});
