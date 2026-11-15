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

  test("queda de rede no envio salva offline em vez de perder o abastecimento", async ({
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

    // A rede cai entre preencher e enviar. A página carregou online, então o
    // abastecimento vai para a fila local (a tela do veículo, sem cache neste
    // contexto novo, mostra o erro de carga — não é o que se testa aqui).
    await page.route("**/auth/v1/user**", (route) => route.abort("failed"));
    await page.route("**/rest/v1/**", (route) => route.abort("failed"));

    await submit.click();

    await expect(
      page.getByText("Salvo offline — será enviado quando houver internet")
    ).toBeVisible();
    await expect(page).toHaveURL(
      new RegExp(`/vehicles/${comVeiculo.vehicleId}$`)
    );

    // O toast não basta: o item tem de estar de fato na fila local.
    const fila = await page.evaluate(
      () =>
        new Promise<{ odometer: number; status: string }[]>((resolve, reject) => {
          const open = indexedDB.open("gasolinha");
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const req = open
              .result.transaction("refuel_outbox")
              .objectStore("refuel_outbox")
              .getAll();
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
          };
        })
    );
    expect(fila.map((i) => [Number(i.odometer), i.status])).toEqual([[12345, "pending"]]);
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

/**
 * Assinante cujo histórico já passou do limite do plano free.
 *
 * Usuário próprio, e não o "pro": o login precisa ser o dono do veículo, senão
 * a RLS esconde o veículo, a página redireciona para o dashboard e o teste
 * passa medindo a tela errada.
 */
test.describe("rede instável — assinante acima do limite free", () => {
  test.use({ storageState: storageStatePath("proComHistorico") });

  /**
   * A tela do relato em produção: assinante Pro com 67 abastecimentos vendo
   * "Seu plano Grátis permite 5 abastecimentos por veículo — 67 de 5".
   */
  test("perfil que falha não vira plano free na tela de abastecimento", async ({
    page,
  }) => {
    const { proComHistorico } = loadUsers();
    await page.route("**/rest/v1/profiles**", (route) => route.abort("failed"));

    await page.goto(`/vehicles/${proComHistorico.vehicleId}/refuel/new`);

    await expect(page.getByRole("heading", { name: ERRO_TITULO })).toBeVisible();
    await expect(
      page.getByRole("heading", {
        name: "Você atingiu o limite de abastecimentos",
      })
    ).toHaveCount(0);
  });

  /**
   * Coluna que o código pede e o banco não tem.
   *
   * Foi assim que o incidente aconteceu de verdade: o deploy levou o código que
   * seleciona "plan, plan_expires_at" antes de add_billing.sql rodar em
   * produção, o PostgREST recusou o select inteiro com 42703, e o fallback
   * silencioso traduziu isso em plano free para todo assinante. Diferente da
   * queda de rede, aqui a resposta CHEGA — e com status 400, não 0.
   */
  test("erro de schema no perfil também não vira plano free", async ({
    page,
  }) => {
    const { proComHistorico } = loadUsers();
    await page.route("**/rest/v1/profiles**", (route) =>
      route.fulfill({
        status: 400,
        contentType: "application/json",
        body: JSON.stringify({
          code: "42703",
          message: 'column profiles.plan_expires_at does not exist',
        }),
      })
    );

    await page.goto(`/vehicles/${proComHistorico.vehicleId}/refuel/new`);

    await expect(page.getByRole("heading", { name: ERRO_TITULO })).toBeVisible();
    await expect(
      page.getByRole("heading", {
        name: "Você atingiu o limite de abastecimentos",
      })
    ).toHaveCount(0);
  });
});
