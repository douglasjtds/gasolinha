import { test, expect } from "./helpers/fixtures";
import {
  createAdminClient,
  deleteRefuels,
  loadUsers,
  seedRefuel,
  storageStatePath,
} from "./helpers/admin";

// Serial: os testes compartilham o mesmo usuário e veículo, e o afterEach
// apaga todos os abastecimentos dele.
test.describe.configure({ mode: "serial" });

test.describe("registro de abastecimento", () => {
  test.use({ storageState: storageStatePath("comVeiculo") });

  test.afterEach(async () => {
    const admin = createAdminClient();
    const { comVeiculo } = loadUsers();
    await deleteRefuels(admin, comVeiculo.id);
  });

  test("primeiro abastecimento vira base, sem km/L", async ({ page }) => {
    const { comVeiculo } = loadUsers();
    await page.goto(`/vehicles/${comVeiculo.vehicleId}/refuel/new`);

    const submit = page.getByRole("button", { name: "Registrar abastecimento" });
    await expect(submit).toBeVisible();

    await expect(
      page.getByText(
        "Este é o primeiro registro, ele servirá como base para calcular o consumo nos próximos."
      )
    ).toBeVisible();

    await page.locator("#odometer").fill("10000");
    // Atenção à ordem no formulário: valor vem antes de litros.
    await page.locator("#total-cost").fill("240,00");
    await page.locator("#liters").fill("40");
    await page.getByTestId("refuel-fuel-gasoline").click();

    await submit.click();

    await expect(page.getByText("Abastecimento registrado!")).toBeVisible();
    await expect(page).toHaveURL(
      new RegExp(`/vehicles/${comVeiculo.vehicleId}$`)
    );

    // km_per_liter é null no primeiro registro, e a linha mostra "Base".
    // Escopado no card da linha: o valor também aparece no card de estatísticas.
    const linha = page.locator('[data-slot="card"]', { hasText: "40.0L" }).last();
    await expect(linha).toContainText("R$ 240,00");
    await expect(linha).toContainText("Base");
  });

  test("segundo abastecimento calcula km/L", async ({ page }) => {
    const admin = createAdminClient();
    const { comVeiculo } = loadUsers();
    await seedRefuel(admin, comVeiculo.id, comVeiculo.vehicleId!, {
      odometer: 10000,
    });

    await page.goto(`/vehicles/${comVeiculo.vehicleId}/refuel/new`);

    const submit = page.getByRole("button", { name: "Registrar abastecimento" });
    await expect(submit).toBeVisible();

    // 400 km rodados / 40 L = 10,0 km/L
    await page.locator("#odometer").fill("10400");
    await page.locator("#total-cost").fill("240,00");
    await page.locator("#liters").fill("40");
    await page.getByTestId("refuel-fuel-gasoline").click();

    // A prévia calcula antes do submit.
    const previa = page.locator("div", { hasText: "Prévia do cálculo" }).last();
    await expect(previa).toContainText("10.0");
    await expect(previa).toContainText("400");

    await submit.click();

    await expect(page).toHaveURL(
      new RegExp(`/vehicles/${comVeiculo.vehicleId}$`)
    );
    await expect(page.getByText("10.0").first()).toBeVisible();
    await expect(page.getByText("Base", { exact: true })).toBeVisible();
  });

  test("odômetro menor que o último registro é rejeitado", async ({ page }) => {
    const admin = createAdminClient();
    const { comVeiculo } = loadUsers();
    await seedRefuel(admin, comVeiculo.id, comVeiculo.vehicleId!, {
      odometer: 10000,
    });

    await page.goto(`/vehicles/${comVeiculo.vehicleId}/refuel/new`);

    const submit = page.getByRole("button", { name: "Registrar abastecimento" });
    await expect(submit).toBeVisible();

    await page.locator("#odometer").fill("9000");

    // Erro ao vivo, enquanto digita (10.000 formatado em pt-BR).
    await expect(
      page.getByText(
        "O odômetro total deve ser maior que o último registro (10.000 km)."
      )
    ).toBeVisible();

    await page.locator("#total-cost").fill("240,00");
    await page.locator("#liters").fill("40");
    await page.getByTestId("refuel-fuel-gasoline").click();
    await submit.click();

    await expect(
      page.getByText(
        "Odômetro deve ser maior que o último registro (10.000 km)."
      )
    ).toBeVisible();
    await expect(page).toHaveURL(/\/refuel\/new/);
  });
});
