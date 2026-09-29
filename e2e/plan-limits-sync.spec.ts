import { test, expect } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PLANS, isUnlimited, type Plan } from "@/lib/plans";
import {
  createAdminClient,
  createTestUser,
  deleteTestUser,
  seedRefuels,
  seedVehicle,
  setPlan,
  type TestUser,
} from "./helpers/admin";

/**
 * Sincronia entre lib/plans.ts e os limites hardcoded nos triggers do Postgres.
 *
 * O CLAUDE.md avisa: "lib/plans.ts is the client-side source of truth and
 * mirrors the SQL limits by hand — keep both in sync." Duas fontes de verdade
 * mantidas na mão divergem; este spec é a guarda.
 *
 * Não usa browser: fala direto com o banco pelo service role.
 *
 * A técnica que torna isso rápido é semear com o plano alto e rebaixar depois.
 * Os triggers de limite só rodam em INSERT (e UPDATE, no caso de vehicles),
 * então mudar profiles.plan depois não revalida as linhas que já existem.
 */

test.describe.configure({ mode: "serial", timeout: 300_000 });

const FUTURO = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
const PLANOS: Plan[] = ["free", "basic", "pro", "enterprise"];

let admin: SupabaseClient;
const criados: TestUser[] = [];

async function usuarioNoPlano(plan: Plan): Promise<TestUser> {
  const user = await createTestUser(admin, `sync-${plan}`);
  criados.push(user);
  return user;
}

/** Permite semear à vontade: os dois planos são ilimitados nos triggers. */
async function destravar(user: TestUser, tabela: "vehicles" | "outras") {
  await setPlan(admin, user.id, tabela === "vehicles" ? "enterprise" : "pro", FUTURO);
}

async function travarEm(user: TestUser, plan: Plan) {
  await setPlan(admin, user.id, plan, plan === "free" ? null : FUTURO);
}

test.beforeAll(() => {
  admin = createAdminClient();
});

test.afterAll(async () => {
  // Tenta todos mesmo se um falhar: parar no primeiro deixaria os demais
  // usuários de teste para trás no projeto de dev.
  const falhas: string[] = [];
  for (const user of criados) {
    try {
      await deleteTestUser(admin, user.id);
    } catch (erro) {
      falhas.push(`${user.email}: ${(erro as Error).message}`);
    }
  }
  if (falhas.length > 0) {
    throw new Error(`Usuários do spec de sincronia não apagados:\n${falhas.join("\n")}`);
  }
});

test("os limites de veículo do SQL batem com lib/plans.ts", async () => {
  for (const plan of PLANOS) {
    const limite = PLANS[plan].vehicleLimit;
    const user = await usuarioNoPlano(plan);

    if (isUnlimited(limite)) {
      // Ilimitado no SQL é -1. Basta provar que passa bem acima de qualquer
      // limite finito declarado (o maior é 4, do pro).
      await travarEm(user, plan);
      for (let i = 0; i < 6; i++) {
        await seedVehicle(admin, user.id, { model: `Veículo ${i}` });
      }
      continue;
    }

    await destravar(user, "vehicles");
    const ids: string[] = [];
    for (let i = 0; i < limite; i++) {
      ids.push(await seedVehicle(admin, user.id, { model: `Veículo ${i}` }));
    }
    await travarEm(user, plan);

    // Exatamente no limite: o próximo tem que falhar.
    const excedente = await admin
      .from("vehicles")
      .insert({
        user_id: user.id,
        model: "Excedente",
        type: "car",
        fuel_types: ["gasoline"],
        is_active: true,
      });
    expect(
      excedente.error?.message,
      `plano ${plan}: lib/plans.ts diz ${limite} veículos, mas o trigger aceitou o ${limite + 1}º`
    ).toContain("vehicle_limit_reached");

    // E abrir uma vaga tem que liberar — é isto que diferencia "tem limite" de
    // "o limite é exatamente N".
    await admin.from("vehicles").delete().eq("id", ids[0]);
    const reposicao = await admin.from("vehicles").insert({
      user_id: user.id,
      model: "Reposição",
      type: "car",
      fuel_types: ["gasoline"],
      is_active: true,
    });
    expect(
      reposicao.error,
      `plano ${plan}: com ${limite - 1} veículos o trigger devia aceitar um novo`
    ).toBeNull();
  }
});

test("os limites de abastecimento do SQL batem com lib/plans.ts", async () => {
  for (const plan of PLANOS) {
    const limite = PLANS[plan].refuelLimitPerVehicle;
    const user = await usuarioNoPlano(plan);
    await destravar(user, "vehicles");
    const vehicleId = await seedVehicle(admin, user.id);

    const inserir = (odometer: number) =>
      admin.from("refuels").insert({
        user_id: user.id,
        vehicle_id: vehicleId,
        odometer,
        liters: 40,
        total_cost: 240,
        fuel_type: "gasoline",
        date: "2026-01-01",
      });

    if (isUnlimited(limite)) {
      await travarEm(user, plan);
      // Um a mais que o maior limite finito declarado (100, do basic).
      await seedRefuels(admin, user.id, vehicleId, 101);
      const { count } = await admin
        .from("refuels")
        .select("*", { count: "exact", head: true })
        .eq("vehicle_id", vehicleId);
      expect(count, `plano ${plan}: devia ser ilimitado`).toBe(101);
      continue;
    }

    await destravar(user, "outras");
    // Insert multi-linha: verificado contra o banco que o trigger enxerga as
    // linhas anteriores do mesmo comando (ver seedRefuels em helpers/admin.ts).
    // Um request por linha gerava ~100 chamadas só aqui, carga suficiente para
    // o projeto de dev começar a derrubar conexão com "fetch failed".
    await seedRefuels(admin, user.id, vehicleId, limite);
    await travarEm(user, plan);

    const excedente = await inserir(99999);
    expect(
      excedente.error?.message,
      `plano ${plan}: lib/plans.ts diz ${limite} abastecimentos, mas o trigger aceitou o ${limite + 1}º`
    ).toContain("refuel_limit_reached");

    const { data: primeira } = await admin
      .from("refuels")
      .select("id")
      .eq("vehicle_id", vehicleId)
      .limit(1)
      .single();
    await admin.from("refuels").delete().eq("id", primeira!.id);

    const reposicao = await inserir(99999);
    expect(
      reposicao.error,
      `plano ${plan}: com ${limite - 1} abastecimentos o trigger devia aceitar um novo`
    ).toBeNull();
  }
});

test("os limites de manutenção do SQL batem com lib/plans.ts", async () => {
  for (const plan of PLANOS) {
    const limite = PLANS[plan].maintenanceLimitPerVehicle;
    const user = await usuarioNoPlano(plan);
    await destravar(user, "vehicles");
    const vehicleId = await seedVehicle(admin, user.id);

    const inserir = (odometer: number) =>
      admin.from("maintenances").insert({
        user_id: user.id,
        vehicle_id: vehicleId,
        types: ["oil_change"],
        date: "2026-01-01",
        odometer,
        total_cost: 300,
      });

    if (isUnlimited(limite)) {
      await travarEm(user, plan);
      for (let i = 0; i < 4; i++) {
        const { error } = await inserir(10000 + i);
        expect(error, `plano ${plan}: devia ser ilimitado`).toBeNull();
      }
      continue;
    }

    if (limite > 0) {
      await destravar(user, "outras");
      for (let i = 0; i < limite; i++) {
        const { error } = await inserir(10000 + i);
        expect(error, `plano ${plan}: falhou ao semear a linha ${i + 1}`).toBeNull();
      }
    }
    await travarEm(user, plan);

    const excedente = await inserir(99999);
    expect(
      excedente.error?.message,
      `plano ${plan}: lib/plans.ts diz ${limite} manutenções, mas o trigger aceitou a ${limite + 1}ª`
    ).toContain("maintenance_limit_reached");
  }
});
