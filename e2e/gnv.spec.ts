import { test, expect } from "./helpers/fixtures";
import {
  createAdminClient,
  deleteRefuels,
  loadUsers,
  seedRefuel,
  storageStatePath,
} from "./helpers/admin";

// Serial: os testes compartilham o mesmo usuário e veículo, e o afterEach
// devolve o veículo ao estado inicial (sem GNV, só o abastecimento base).
test.describe.configure({ mode: "serial" });

test.describe("GNV", () => {
  test.use({ storageState: storageStatePath("gnv"), hideGnvNotice: false });

  test.afterEach(async () => {
    const admin = createAdminClient();
    const { gnv } = loadUsers();
    await admin
      .from("vehicles")
      .update({ fuel_types: ["gasoline", "ethanol"] })
      .eq("id", gnv.vehicleId!);
    await deleteRefuels(admin, gnv.id);
    await seedRefuel(admin, gnv.id, gnv.vehicleId!);
  });

  test("aviso leva à edição e some depois de salvar o veículo", async ({ page }) => {
    const { gnv } = loadUsers();
    await page.goto("/dashboard");

    const aviso = page.getByTestId("gnv-notice");
    await expect(aviso).toBeVisible();
    await aviso.getByRole("button", { name: "Adicionar" }).click();

    await expect(page).toHaveURL(new RegExp(`/vehicles/${gnv.vehicleId}/edit$`));
    // Combustíveis já usados em abastecimentos ficam travados; GNV é só somar.
    await page.getByTestId("fuel-cng").click();
    await page.getByRole("button", { name: "Salvar alterações" }).click();

    await expect(page.getByText("Veículo atualizado!")).toBeVisible();
    await expect(page.getByText("Gasolina, Etanol, GNV")).toBeVisible();

    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Seus veículos" })).toBeVisible();
    await expect(page.getByTestId("gnv-notice")).toHaveCount(0);
  });

  test("abastecimento GNV usa m³ e km/m³", async ({ page }) => {
    const admin = createAdminClient();
    const { gnv } = loadUsers();
    await admin
      .from("vehicles")
      .update({ fuel_types: ["gasoline", "ethanol", "cng"] })
      .eq("id", gnv.vehicleId!);

    await page.goto(`/vehicles/${gnv.vehicleId}/refuel/new`);
    const submit = page.getByRole("button", { name: "Registrar abastecimento" });
    await expect(submit).toBeVisible();

    await page.getByTestId("refuel-fuel-cng").click();
    await expect(page.getByText("m³ abastecidos")).toBeVisible();

    // 300 km rodados desde o abastecimento base / 20 m³ = 15,0 km/m³
    await page.locator("#odometer").fill("10300");
    await page.locator("#total-cost").fill("100,00");
    await page.locator("#liters").fill("20");

    const previa = page.locator("div", { hasText: "Prévia do cálculo" }).last();
    await expect(previa).toContainText("15.0");
    await expect(previa).toContainText("km/m³");
    await expect(previa).toContainText("por m³");

    await submit.click();
    await expect(page.getByText("Abastecimento registrado!")).toBeVisible();

    const linha = page.locator('[data-slot="card"]', { hasText: "20.0m³" }).last();
    await expect(linha).toContainText("15.0");
    await expect(linha).toContainText("km/m³");
    // A base é de gasolina e não tem consumo: a única média é a do GNV.
    await expect(page.getByText("km/m³ médio")).toBeVisible();
  });

  test("depois de 3 sessões o aviso não aparece mais", async ({ page }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem("gasolinha:gnv-notice-views", "3");
    });
    await page.goto("/dashboard");

    await expect(page.getByRole("heading", { name: "Seus veículos" })).toBeVisible();
    await expect(page.getByTestId("gnv-notice")).toHaveCount(0);
  });
});
