import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  PLANS,
  PLAN_ORDER,
  PUBLIC_PLANS,
  getEffectivePlan,
  isPayablePlan,
  isPlan,
  isUnlimited,
  nextPlan,
  type Plan,
} from "@/lib/plans";

const DIA = 24 * 60 * 60 * 1000;
const ONTEM = new Date(Date.now() - DIA);
const AMANHA = new Date(Date.now() + DIA);

describe("getEffectivePlan", () => {
  test("valor que não é plano cai para grátis", () => {
    assert.equal(getEffectivePlan("premium", AMANHA), "free");
    assert.equal(getEffectivePlan(null, AMANHA), "free");
    assert.equal(getEffectivePlan(42, AMANHA), "free");
  });

  test("grátis continua grátis, mesmo com data de expiração no futuro", () => {
    assert.equal(getEffectivePlan("free", AMANHA), "free");
  });

  test("plano pago sem data de expiração é preservado", () => {
    assert.equal(getEffectivePlan("pro", null), "pro");
    assert.equal(getEffectivePlan("basic", undefined), "basic");
  });

  test("expiração no futuro preserva o plano", () => {
    assert.equal(getEffectivePlan("basic", AMANHA), "basic");
  });

  test("expiração no passado rebaixa para grátis", () => {
    assert.equal(getEffectivePlan("basic", ONTEM), "free");
    assert.equal(getEffectivePlan("enterprise", ONTEM), "free");
  });

  test("aceita a data como string ISO, não só como Date", () => {
    assert.equal(getEffectivePlan("pro", AMANHA.toISOString()), "pro");
    assert.equal(getEffectivePlan("pro", ONTEM.toISOString()), "free");
  });

  // Decisão deliberada, documentada em lib/plans.ts: não dá para afirmar que
  // expirou, e rebaixar por erro de parse é pior do que dar um período a mais.
  test("data inválida preserva o plano em vez de rebaixar", () => {
    assert.equal(getEffectivePlan("pro", "não é uma data"), "pro");
  });
});

describe("guards e ordem dos planos", () => {
  test("isPlan aceita só os quatro planos", () => {
    for (const plan of PLAN_ORDER) assert.equal(isPlan(plan), true);
    assert.equal(isPlan("premium"), false);
    assert.equal(isPlan(null), false);
  });

  test("isPayablePlan exclui grátis e enterprise", () => {
    assert.equal(isPayablePlan("basic"), true);
    assert.equal(isPayablePlan("pro"), true);
    assert.equal(isPayablePlan("free"), false);
    assert.equal(isPayablePlan("enterprise"), false);
  });

  test("nextPlan sobe um degrau e para no topo", () => {
    assert.equal(nextPlan("free"), "basic");
    assert.equal(nextPlan("basic"), "pro");
    assert.equal(nextPlan("pro"), "enterprise");
    assert.equal(nextPlan("enterprise"), null);
  });

  test("isUnlimited reconhece Infinity e só ele", () => {
    assert.equal(isUnlimited(Infinity), true);
    assert.equal(isUnlimited(100), false);
    assert.equal(isUnlimited(0), false);
  });
});

describe("consistência da tabela PLANS", () => {
  test("PLAN_ORDER cobre exatamente as chaves de PLANS", () => {
    assert.deepEqual([...PLAN_ORDER].sort(), Object.keys(PLANS).sort());
  });

  test("PUBLIC_PLANS é subconjunto de PLAN_ORDER", () => {
    for (const plan of PUBLIC_PLANS) {
      assert.ok(PLAN_ORDER.includes(plan), `${plan} não está em PLAN_ORDER`);
    }
  });

  // planPriceCents() (lib/billing.ts) assume esse contrato: todo plano vendido
  // pelo app tem preço, e todo plano com preço é vendável.
  test("ter priceCents e ser vendável são a mesma coisa", () => {
    for (const plan of PLAN_ORDER) {
      assert.equal(
        PLANS[plan].priceCents !== null,
        isPayablePlan(plan),
        `${plan}: priceCents e isPayablePlan discordam`
      );
    }
  });

  test("cada plano se declara com o próprio id", () => {
    for (const plan of PLAN_ORDER) {
      assert.equal(PLANS[plan].id, plan);
    }
  });

  test("os limites crescem conforme o plano sobe", () => {
    const limites = (p: Plan) => [
      PLANS[p].vehicleLimit,
      PLANS[p].refuelLimitPerVehicle,
      PLANS[p].maintenanceLimitPerVehicle,
    ];

    for (let i = 1; i < PLAN_ORDER.length; i++) {
      const anterior = limites(PLAN_ORDER[i - 1]);
      const atual = limites(PLAN_ORDER[i]);
      for (let j = 0; j < atual.length; j++) {
        assert.ok(
          atual[j] >= anterior[j],
          `${PLAN_ORDER[i]} tem limite menor que ${PLAN_ORDER[i - 1]}`
        );
      }
    }
  });
});
