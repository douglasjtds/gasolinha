import { test, expect } from "./helpers/fixtures";
import {
  createAdminClient,
  deleteVehicles,
  loadUsers,
  seedVehicle,
  storageStatePath,
} from "./helpers/admin";

/**
 * Plano vencido.
 *
 * O usuário tem plan = "basic" e plan_expires_at no passado. effective_plan
 * (supabase/schema.sql:95-108) devolve "free" sozinho — sem job, sem cron. É a
 * regra de negócio que menos aparece na interface, e a que teste manual não
 * pega: só vira visível quando alguém tenta passar do limite.
 */
test.describe("plano vencido cai para grátis", () => {
  test.use({ storageState: storageStatePath("expirado") });

  test("basic vencido é tratado como grátis no limite de veículos", async ({
    page,
  }) => {
    await page.goto("/vehicles/new");

    await expect(
      page.getByRole("heading", { name: "Você atingiu o limite de veículos" })
    ).toBeVisible();
    // Se isto virar "Seu plano Básico permite 2 veículos.", effective_plan
    // parou de rebaixar plano vencido.
    await expect(
      page.getByText("Seu plano Grátis permite 1 veículo.")
    ).toBeVisible();
    await expect(page.getByText("1 de 1")).toBeVisible();
  });
});

/**
 * Limite do basic: 2 veículos. Prova que o limite é dirigido pelo plano, e não
 * hardcoded em 1.
 */
test.describe("limite do plano basic", () => {
  test.use({ storageState: storageStatePath("basic") });
  test.describe.configure({ mode: "serial" });

  test.afterEach(async () => {
    const admin = createAdminClient();
    const { basic } = loadUsers();
    await deleteVehicles(admin, basic.id);
    await seedVehicle(admin, basic.id);
  });

  test("com 1 veículo o formulário abre e o 2º é cadastrado", async ({ page }) => {
    await page.goto("/vehicles/new");

    const submit = page.getByRole("button", { name: "Cadastrar veículo" });
    await expect(submit).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Você atingiu o limite de veículos" })
    ).toHaveCount(0);

    await page.locator("#vehicle-model").fill("Sportster Iron 883");
    await page.getByTestId("vehicle-type-motorcycle").click();
    await submit.click();

    await expect(page.getByText("Veículo cadastrado com sucesso!")).toBeVisible();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(
      page.getByRole("heading", { name: "Sportster Iron 883" })
    ).toBeVisible();
  });

  test("com 2 veículos cai no upsell do basic", async ({ page }) => {
    const admin = createAdminClient();
    const { basic } = loadUsers();
    await seedVehicle(admin, basic.id, { model: "Segundo veículo" });

    await page.goto("/vehicles/new");

    await expect(
      page.getByRole("heading", { name: "Você atingiu o limite de veículos" })
    ).toBeVisible();
    await expect(
      page.getByText("Seu plano Básico permite 2 veículos.")
    ).toBeVisible();
    await expect(page.getByText("2 de 2")).toBeVisible();
  });
});

/**
 * Plano com limite ilimitado. Testar "ilimitado" semeando milhares de linhas
 * seria caro; a própria UI ramifica em isUnlimited (vehicles/[id]/page.tsx),
 * então basta conferir a ramificação.
 */
test.describe("plano pro tem abastecimentos ilimitados", () => {
  test.use({ storageState: storageStatePath("pro") });

  test("medidor mostra contagem sem limite e sem barra", async ({ page }) => {
    const { pro } = loadUsers();
    await page.goto(`/vehicles/${pro.vehicleId}`);

    await expect(page.getByText("Registros usados")).toBeVisible();
    await expect(page.getByText("1 registros")).toBeVisible();
    await expect(page.getByText(/\d+ de \d+/)).toHaveCount(0);
  });

  test("formulário de abastecimento abre normalmente", async ({ page }) => {
    const { pro } = loadUsers();
    await page.goto(`/vehicles/${pro.vehicleId}/refuel/new`);

    await expect(
      page.getByRole("button", { name: "Registrar abastecimento" })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", {
        name: "Você atingiu o limite de abastecimentos",
      })
    ).toHaveCount(0);
  });
});
