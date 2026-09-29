import { test, expect } from "./helpers/fixtures";
import { loadUsers, storageStatePath } from "./helpers/admin";

/**
 * Rede instável: a página carregou, e depois as chamadas ao Supabase falham.
 *
 * O supabase-js quase nunca rejeita em falha de rede — ele resolve com erro:
 * getUser() devolve { user: null, error } e o PostgREST devolve
 * { data: null, status: 0 }. Uma tela que olha só para user/data confunde a
 * queda com "deslogado", "não existe" ou "plano free". Estes testes garantem
 * que nenhuma tela mente nesses casos.
 *
 * page.route só intercepta o browser: o proxy.ts no servidor continua
 * autenticando normalmente, que é justamente o cenário do celular com sinal
 * ruim. Cada teste roda num contexto novo, então não há cache em localStorage.
 */

const ERRO_TITULO = "Não foi possível carregar";

test.describe("rede instável — usuário free com veículo", () => {
  test.use({ storageState: storageStatePath("comVeiculo") });

  test("erro com retry em vez de spinner infinito, e o retry recupera", async ({
    page,
  }) => {
    const { comVeiculo } = loadUsers();
    await page.route("**/rest/v1/**", (route) => route.abort("failed"));

    await page.goto(`/vehicles/${comVeiculo.vehicleId}/refuel/new`);

    await expect(page.getByRole("heading", { name: ERRO_TITULO })).toBeVisible();
    await expect(page).toHaveURL(/\/refuel\/new$/);

    // A rede volta: "Tentar novamente" refaz a busca sem recarregar a página.
    await page.unroute("**/rest/v1/**");
    await page.getByRole("button", { name: "Tentar novamente" }).click();

    await expect(
      page.getByRole("button", { name: "Registrar abastecimento" })
    ).toBeVisible();
  });

  test("falha no getUser não manda o usuário logado para o login", async ({
    page,
  }) => {
    const { comVeiculo } = loadUsers();
    await page.route("**/auth/v1/user**", (route) => route.abort("failed"));

    await page.goto(`/vehicles/${comVeiculo.vehicleId}/refuel/new`);

    await expect(page.getByRole("heading", { name: ERRO_TITULO })).toBeVisible();
    await expect(page).toHaveURL(/\/refuel\/new$/);
  });

  test("falha na consulta do veículo não é lida como veículo inexistente", async ({
    page,
  }) => {
    const { comVeiculo } = loadUsers();
    await page.route("**/rest/v1/vehicles**", (route) => route.abort("failed"));

    await page.goto(`/vehicles/${comVeiculo.vehicleId}`);

    await expect(page.getByRole("heading", { name: ERRO_TITULO })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/vehicles/${comVeiculo.vehicleId}$`));
  });

  test("dashboard não mostra estado vazio falso", async ({ page }) => {
    await page.route("**/rest/v1/**", (route) => route.abort("failed"));

    await page.goto("/dashboard");

    await expect(page.getByRole("heading", { name: ERRO_TITULO })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Nenhum veículo cadastrado" })
    ).toHaveCount(0);
  });

  test("queda de rede no envio mantém o formulário preenchido", async ({
    page,
  }) => {
    const { comVeiculo } = loadUsers();
    await page.goto(`/vehicles/${comVeiculo.vehicleId}/refuel/new`);

    const submit = page.getByRole("button", { name: "Registrar abastecimento" });
    await expect(submit).toBeVisible();

    await page.locator("#odometer").fill("12345");
    await page.locator("#total-cost").fill("250,00");
    await page.locator("#liters").fill("42,5");
    await page.getByTestId("refuel-fuel-gasoline").click();

    // A rede cai entre preencher e enviar.
    await page.route("**/auth/v1/user**", (route) => route.abort("failed"));
    await page.route("**/rest/v1/**", (route) => route.abort("failed"));

    await submit.click();

    await expect(
      page.getByText("Sem conexão. Seus dados continuam aqui — tente enviar de novo.")
    ).toBeVisible();
    await expect(page).toHaveURL(/\/refuel\/new$/);
    await expect(page.locator("#odometer")).toHaveValue("12345");
    await expect(page.locator("#total-cost")).toHaveValue("250,00");
    await expect(page.locator("#liters")).toHaveValue("42,5");
    await expect(submit).toBeEnabled();
  });
});

test.describe("rede instável — assinante", () => {
  test.use({ storageState: storageStatePath("pro") });

  test("perfil que falha não vira plano free com tela de upgrade", async ({
    page,
  }) => {
    const { pro } = loadUsers();
    await page.route("**/rest/v1/profiles**", (route) => route.abort("failed"));

    await page.goto(`/vehicles/${pro.vehicleId}/maintenance/new`);

    await expect(page.getByRole("heading", { name: ERRO_TITULO })).toBeVisible();
    await expect(
      page.getByRole("heading", {
        name: "Manutenções estão disponíveis nos planos pagos",
      })
    ).toHaveCount(0);
  });
});
