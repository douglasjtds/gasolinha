import { test, expect } from "./helpers/fixtures";
import {
  createAdminClient,
  deleteVehicles,
  loadUsers,
  storageStatePath,
} from "./helpers/admin";

// Serial: os testes compartilham o usuário free, e um veículo criado por um
// deles manda os outros para o upsell de limite.
test.describe.configure({ mode: "serial" });

test.describe("cadastro de veículo", () => {
  test.use({ storageState: storageStatePath("novo") });

  // A UI só faz soft delete (is_active = false), que não libera o limite
  // contado pelo trigger. Sem hard delete aqui, um retry cairia no upsell.
  test.afterEach(async () => {
    const admin = createAdminClient();
    const { novo } = loadUsers();
    await deleteVehicles(admin, novo.id);
  });

  test("submeter sem modelo mostra erro de validação", async ({ page }) => {
    await page.goto("/vehicles/new");

    // A página renderiza só um spinner enquanto checa o limite do plano.
    const submit = page.getByRole("button", { name: "Cadastrar veículo" });
    await expect(submit).toBeVisible();

    await submit.click();

    await expect(page.getByText("Informe o modelo do veículo.")).toBeVisible();
    await expect(page).toHaveURL(/\/vehicles\/new/);
  });

  test("cadastra o veículo e volta para o dashboard", async ({ page }) => {
    await page.goto("/vehicles/new");

    const submit = page.getByRole("button", { name: "Cadastrar veículo" });
    await expect(submit).toBeVisible();

    await page.locator("#vehicle-model").fill("Argo 1.0");
    await page.locator("#vehicle-nickname").fill("Foguete");
    await page.getByTestId("vehicle-type-car").click();

    // Escolher "Carro" auto-marca gasolina e etanol (lib/fuel-rules.ts).
    await expect(
      page.getByTestId("fuel-gasoline").getByRole("checkbox")
    ).toBeChecked();
    await expect(
      page.getByTestId("fuel-ethanol").getByRole("checkbox")
    ).toBeChecked();

    await submit.click();

    await expect(page.getByText("Veículo cadastrado com sucesso!")).toBeVisible();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole("heading", { name: "Argo 1.0" })).toBeVisible();
    await expect(page.getByText("Carro · Gasolina, Etanol")).toBeVisible();
  });

  test("moto não aceita GNV; carro aceita", async ({ page }) => {
    await page.goto("/vehicles/new");
    await expect(
      page.getByRole("button", { name: "Cadastrar veículo" })
    ).toBeVisible();

    await page.getByTestId("vehicle-type-motorcycle").click();
    await expect(page.getByTestId("fuel-cng").getByRole("checkbox")).toBeDisabled();

    await page.getByTestId("vehicle-type-car").click();
    await expect(page.getByTestId("fuel-cng").getByRole("checkbox")).toBeEnabled();
  });
});
