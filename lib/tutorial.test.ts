import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  dismissTutorial,
  getVisibleClips,
  isTutorialDismissed,
  tutorialDismissedKey,
  type KeyValueStorage,
} from "@/lib/tutorial";

const ZERO = { vehicleCount: 0, refuelCount: 0, maintenanceCount: 0 };
const ALL = { vehicleCount: 1, refuelCount: 1, maintenanceCount: 1 };

describe("getVisibleClips", () => {
  test("auto, conta zerada, free", () => {
    assert.deepEqual(getVisibleClips({ ...ZERO, plan: "free", mode: "auto" }), [
      { id: "vehicle", teaser: false },
      { id: "refuel", teaser: false },
      { id: "maintenance", teaser: true },
    ]);
  });
  test("auto, conta zerada, pro: manutenção sem teaser", () => {
    const clips = getVisibleClips({ ...ZERO, plan: "pro", mode: "auto" });
    assert.deepEqual(clips[2], { id: "maintenance", teaser: false });
  });
  test("auto, com veículo e sem abastecimento: sem vehicle", () => {
    const clips = getVisibleClips({ ...ZERO, vehicleCount: 1, plan: "free", mode: "auto" });
    assert.ok(!clips.some((c) => c.id === "vehicle"));
  });
  test("auto, tudo >= 1: vazio", () => {
    assert.deepEqual(getVisibleClips({ ...ALL, plan: "pro", mode: "auto" }), []);
  });
  test("auto, free, vehicle 1 e refuel 3", () => {
    assert.deepEqual(
      getVisibleClips({ vehicleCount: 1, refuelCount: 3, maintenanceCount: 0, plan: "free", mode: "auto" }),
      [{ id: "maintenance", teaser: true }],
    );
  });
  test("review, tudo >= 1, free: os três com teaser", () => {
    assert.deepEqual(getVisibleClips({ ...ALL, plan: "free", mode: "review" }), [
      { id: "vehicle", teaser: false },
      { id: "refuel", teaser: false },
      { id: "maintenance", teaser: true },
    ]);
  });
  test("ordem sempre vehicle, refuel, maintenance", () => {
    for (const mode of ["auto", "review"] as const) {
      const ids = getVisibleClips({ ...ZERO, plan: "basic", mode }).map((c) => c.id);
      assert.deepEqual(ids, ["vehicle", "refuel", "maintenance"]);
    }
  });
});

describe("dispensa", () => {
  test("chave", () => {
    assert.equal(tutorialDismissedKey("abc"), "gasolinha:tutorial-dismissed:abc");
    assert.ok(!tutorialDismissedKey("abc").startsWith("gasolinha:cache:"));
  });
  test("storage em Map", () => {
    const m = new Map<string, string>();
    const s: KeyValueStorage = {
      getItem: (k) => m.get(k) ?? null,
      setItem: (k, v) => void m.set(k, v),
    };
    assert.equal(isTutorialDismissed("a", s), false);
    dismissTutorial("a", s);
    assert.equal(isTutorialDismissed("a", s), true);
    assert.equal(isTutorialDismissed("b", s), false);
  });
  test("storage que lança", () => {
    const s: KeyValueStorage = {
      getItem: () => { throw new Error("x"); },
      setItem: () => { throw new Error("x"); },
    };
    assert.equal(isTutorialDismissed("throw-a", s), false);
    assert.doesNotThrow(() => dismissTutorial("throw-a", s));
  });
  test("storage que lança: dispensa vale em memória", () => {
    const s: KeyValueStorage = {
      getItem: () => { throw new Error("x"); },
      setItem: () => { throw new Error("x"); },
    };
    assert.equal(isTutorialDismissed("mem-x", s), false);
    dismissTutorial("mem-x", s);
    assert.equal(isTutorialDismissed("mem-x", s), true);
    assert.equal(isTutorialDismissed("mem-y", s), false);
  });
  test("storage null", () => {
    assert.equal(isTutorialDismissed("null-a", null), false);
    assert.doesNotThrow(() => dismissTutorial("null-a", null));
  });
});
