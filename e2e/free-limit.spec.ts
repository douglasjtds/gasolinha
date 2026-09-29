import { test, expect } from "./helpers/fixtures";
import { loadUsers, storageStatePath } from "./helpers/admin";

test.describe("limites do plano grátis", () => {
  test.use({ storageState: storageStatePath("noLimite") });

  test("veículo no limite mostra a tela de upsell", async ({ page }) => {
    await page.goto("/vehicles/new");

    // A UpsellScreen substitui o formulário inteiro.
    await expect(
      page.getByRole("heading", { name: "Você atingiu o limite de veículos" })
    ).toBeVisible();
    await expect(
      page.getByText("Seu plano Grátis permite 1 veículo.")
    ).toBeVisible();
    await expect(page.getByText("1 de 1")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Cadastrar veículo" })
    ).toHaveCount(0);
  });

  test("abastecimento no limite mostra a tela de upsell", async ({ page }) => {
    const { noLimite } = loadUsers();
    await page.goto(`/vehicles/${noLimite.vehicleId}/refuel/new`);

    await expect(
      page.getByRole("heading", {
        name: "Você atingiu o limite de abastecimentos",
      })
    ).toBeVisible();
    await expect(
      page.getByText("Seu plano Grátis permite 5 abastecimentos por veículo.")
    ).toBeVisible();
    await expect(page.getByText("5 de 5")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Registrar abastecimento" })
    ).toHaveCount(0);
  });

  test("dashboard esconde o link de novo veículo no limite", async ({ page }) => {
    await page.goto("/dashboard");

    await expect(page.getByRole("heading", { name: "Seus veículos" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Novo veículo" })).toHaveCount(0);
  });

  test("medidor de uso mostra 5 de 5 no veículo", async ({ page }) => {
    const { noLimite } = loadUsers();
    await page.goto(`/vehicles/${noLimite.vehicleId}`);

    await expect(page.getByText("Registros usados")).toBeVisible();
    await expect(page.getByText("5 de 5")).toBeVisible();
  });
});
