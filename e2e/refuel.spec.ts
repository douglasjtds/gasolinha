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

// Três registros com números distintos, para o resumo de 2 deles não coincidir
// com o geral: A (base) → B (300 km / 20 L = 15) → C (500 km / 50 L = 10).
async function seedTrecho() {
  const admin = createAdminClient();
  const { comVeiculo } = loadUsers();
  const v = comVeiculo.vehicleId!;
  await seedRefuel(admin, comVeiculo.id, v, {
    odometer: 10000, liters: 40, total_cost: 240, date: "2026-01-01",
  });
  await seedRefuel(admin, comVeiculo.id, v, {
    odometer: 10300, liters: 20, total_cost: 150, price_per_liter: 7.5,
    date: "2026-01-05", km_driven: 300, km_per_liter: 15,
    notes: "Ida para Ouro Preto",
  });
  await seedRefuel(admin, comVeiculo.id, v, {
    odometer: 10800, liters: 50, total_cost: 300, price_per_liter: 6,
    date: "2026-01-10", km_driven: 500, km_per_liter: 10,
  });
}

test.describe("resumo de abastecimentos selecionados", () => {
  test.use({ storageState: storageStatePath("comVeiculo") });

  test.beforeEach(seedTrecho);

  test.afterEach(async () => {
    const admin = createAdminClient();
    const { comVeiculo } = loadUsers();
    await deleteRefuels(admin, comVeiculo.id);
  });

  test("resume só os marcados, sem mexer nos cards do topo", async ({ page }) => {
    const { comVeiculo } = loadUsers();
    await page.goto(`/vehicles/${comVeiculo.vehicleId}`);

    // Card geral: média simples de 15 e 10.
    await expect(page.getByText("12.5")).toBeVisible();

    // A observação aparece resumida na linha, para ajudar a achar a viagem.
    await expect(
      page.locator('[data-slot="card"]', { hasText: "20.0L" }).last()
    ).toContainText("Ida para Ouro Preto");

    await page.getByRole("button", { name: "Selecionar" }).click();
    await expect(page.getByText("Toque para marcar os abastecimentos")).toBeVisible();
    // As ações do swipe não ficam renderizadas por trás dos cards. `exact`
    // evita casar com "Excluir veículo" do cabeçalho; `includeHidden` porque,
    // com o card fechado, as ações ficam `invisible` e o getByRole as ignoraria.
    const swipeAction = (role: "link" | "button", name: string) =>
      page.getByRole(role, { name, exact: true, includeHidden: true });
    await expect(swipeAction("link", "Editar")).toHaveCount(0);
    await expect(swipeAction("button", "Excluir")).toHaveCount(0);

    const verResumo = page.getByRole("button", { name: "Ver resumo" });
    await expect(verResumo).toBeDisabled();

    await page.locator('[data-slot="card"]', { hasText: "20.0L" }).last().click();
    await page.locator('[data-slot="card"]', { hasText: "50.0L" }).last().click();
    await expect(page.getByText("2 selecionados")).toBeVisible();
    await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(2);

    await verResumo.click();
    const modal = page.getByRole("dialog");
    await expect(modal).toContainText("2 abastecimentos selecionados");
    await expect(modal).toContainText("05/01/2026 a 10/01/2026");
    // Ponderado: 800 km / 70 L = 11,4 (a média simples daria 12,5).
    await expect(modal).toContainText("11,4 km/L");
    await expect(modal).toContainText("800 km");
    await expect(modal).toContainText("R$ 450,00");
    await expect(modal).toContainText("70,0 L");
    await expect(modal).toContainText("R$ 6,43/L");
    await expect(modal).toContainText("R$ 0,56/km");

    await modal.getByRole("button", { name: "Fechar" }).click();
    await expect(modal).toHaveCount(0);
    // Fechar o modal mantém a seleção; o topo continua com o geral.
    await expect(page.getByText("2 selecionados")).toBeVisible();
    await expect(page.getByText("12.5")).toBeVisible();

    await page.getByRole("button", { name: "Cancelar" }).click();
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Ver resumo" })).toHaveCount(0);

    // Fora do modo seleção, tocar volta a abrir os detalhes.
    await page.locator('[data-slot="card"]', { hasText: "20.0L" }).last().click();
    await expect(page.getByRole("dialog")).toContainText("Detalhes do abastecimento");
  });

  test.describe("aviso da novidade", () => {
    test.use({ hideSelectionSummaryNotice: false });

    test("Experimentar entra no modo seleção e o aviso some", async ({ page }) => {
      const { comVeiculo } = loadUsers();
      await page.goto(`/vehicles/${comVeiculo.vehicleId}`);

      const aviso = page.getByTestId("selection-summary-notice");
      await expect(aviso).toBeVisible();
      await aviso.getByRole("button", { name: "Experimentar" }).click();

      await expect(page.getByRole("button", { name: "Ver resumo" })).toBeVisible();
      await expect(page.getByRole("checkbox")).toHaveCount(3);

      await page.reload();
      await expect(page.getByRole("button", { name: "Selecionar" })).toBeVisible();
      await expect(page.getByTestId("selection-summary-notice")).toHaveCount(0);
    });

    test("depois de 3 sessões o aviso não aparece mais", async ({ page }) => {
      const { comVeiculo } = loadUsers();
      await page.addInitScript(() => {
        window.localStorage.setItem("gasolinha:selection-summary-notice-views", "3");
      });
      await page.goto(`/vehicles/${comVeiculo.vehicleId}`);

      await expect(page.getByRole("button", { name: "Selecionar" })).toBeVisible();
      await expect(page.getByTestId("selection-summary-notice")).toHaveCount(0);
    });
  });
});
