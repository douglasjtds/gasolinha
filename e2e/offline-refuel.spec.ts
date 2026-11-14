import type { Page } from "@playwright/test";
import { test, expect } from "./helpers/fixtures";
import {
  createAdminClient,
  deleteRefuels,
  seedRefuel,
  seedRefuels,
  loadUsers,
  storageStatePath,
} from "./helpers/admin";

/**
 * Leitura offline: telas já visitadas continuam mostrando o cache quando o
 * Supabase está inalcançável. Offline, getUser() lança LoadError (não devolve
 * "sem usuário"), então a tela não vai para /login — usa a última identidade.
 * Mesmo padrão de network-failure.spec.ts: page.route só intercepta o browser.
 */

// Serial: os testes compartilham o usuário "offline" e o afterEach apaga os
// abastecimentos dele; em paralelo um apagaria as linhas do outro.
test.describe.configure({ mode: "serial" });

const ERRO_TITULO = "Não foi possível carregar";

// Tira o plano do cache (como faz a limpeza depois de editar um veículo).
// Espera a rede assentar antes: o layout busca o perfil ao montar e regrava o
// plano quando a resposta chega — removido antes disso, ele voltava logo em
// seguida e o teste via o plano Grátis de novo, de vez em quando.
async function removerPlanoDoCache(page: Page, userId: string) {
  await page.waitForLoadState("networkidle");
  await page.evaluate((id) => {
    window.localStorage.removeItem(`gasolinha:cache:plan:${id}`);
  }, userId);
}

test.describe("leitura offline — usuário free com veículo", () => {
  test.use({ storageState: storageStatePath("offline") });

  test.afterEach(async () => {
    const admin = createAdminClient();
    const { offline } = loadUsers();
    await deleteRefuels(admin, offline.id);
  });

  async function cortarRede(page: import("@playwright/test").Page) {
    await page.route("**/rest/v1/**", (route) => route.abort("failed"));
    await page.route("**/auth/v1/**", (route) => route.abort("failed"));
  }

  test("dashboard mostra o veículo em cache ao recarregar sem rede", async ({
    page,
  }) => {
    await page.goto("/dashboard");
    await expect(page.getByText("Foguete").first()).toBeVisible();

    await cortarRede(page);
    await page.reload();

    await expect(page.getByText("Foguete").first()).toBeVisible();
    await expect(page.getByText(ERRO_TITULO)).toHaveCount(0);
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test("sem plano em cache, offline não mostra limites do free", async ({
    page,
  }) => {
    const { offline } = loadUsers();
    await page.goto("/dashboard");
    await expect(page.getByText("Foguete").first()).toBeVisible();
    await page.goto(`/vehicles/${offline.vehicleId}`);
    await expect(page.getByText("Registros usados")).toBeVisible();

    // O plano some do cache (ex.: limpeza após editar veículo).
    await removerPlanoDoCache(page, offline.id);

    await cortarRede(page);
    await page.reload();

    await expect(page.getByText("Foguete").first()).toBeVisible();
    await expect(page.getByText(ERRO_TITULO)).toHaveCount(0);
    await expect(page.getByText("Registros usados")).toHaveCount(0);
    await expect(page.getByText(/\d+ de \d+/)).toHaveCount(0);

    await page.goto("/dashboard");
    await expect(page.getByText("Foguete").first()).toBeVisible();
    await expect(page.getByText("Grátis")).toHaveCount(0);
  });

  test("tela do veículo mostra o cache ao recarregar sem rede", async ({
    page,
  }) => {
    const { offline } = loadUsers();
    await page.goto(`/vehicles/${offline.vehicleId}`);
    await expect(page.getByText("Foguete").first()).toBeVisible();

    await cortarRede(page);
    await page.reload();

    await expect(page.getByText("Foguete").first()).toBeVisible();
    await expect(page.getByText(ERRO_TITULO)).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/vehicles/${offline.vehicleId}$`));
  });
});

/**
 * Escrita offline: o formulário de abastecimento grava na fila local quando o
 * Supabase está inalcançável, e o runner envia quando a rede volta.
 */
test.describe("abastecimento offline — usuário free com veículo", () => {
  test.use({ storageState: storageStatePath("offline") });

  test.afterEach(async () => {
    const admin = createAdminClient();
    const { offline } = loadUsers();
    await deleteRefuels(admin, offline.id);
  });

  // O navegador avisa a queda com o evento "offline"; o page.route sozinho não
  // o dispara, e o indicador só reverifica a conexão quando o recebe.
  async function cortarRede(page: Page) {
    await page.route("**/rest/v1/**", (route) => route.abort("failed"));
    await page.route("**/auth/v1/**", (route) => route.abort("failed"));
    await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  }

  async function religarRede(page: Page) {
    await page.unroute("**/rest/v1/**");
    await page.unroute("**/auth/v1/**");
  }

  // Visita online ao veículo: é ela que enche o cache que o formulário lê.
  async function visitarVeiculo(page: Page, vehicleId: string) {
    await page.goto(`/vehicles/${vehicleId}`);
    await expect(page.getByText("Foguete").first()).toBeVisible();
  }

  async function preencherTotal(page: Page, odometro: string) {
    await page.locator("#odometer").fill(odometro);
    await page.locator("#total-cost").fill("250,00");
    await page.locator("#liters").fill("40");
    await page.getByTestId("refuel-fuel-gasoline").click();
  }

  async function idsNaFila(page: Page): Promise<string[]> {
    return page.evaluate(
      () =>
        new Promise<string[]>((resolve, reject) => {
          const open = indexedDB.open("gasolinha");
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const req = open
              .result.transaction("refuel_outbox")
              .objectStore("refuel_outbox")
              .getAllKeys();
            req.onsuccess = () => resolve(req.result as string[]);
            req.onerror = () => reject(req.error);
          };
        })
    );
  }

  async function refuelsNoServidor(userId: string) {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("refuels")
      .select("id, odometer, km_driven")
      .eq("user_id", userId)
      .order("odometer", { ascending: true });
    if (error) throw new Error(error.message);
    return data ?? [];
  }

  test("envio sem rede salva na fila e o sync grava com o mesmo id", async ({
    page,
  }) => {
    const { offline } = loadUsers();
    await visitarVeiculo(page, offline.vehicleId!);
    await page.goto(`/vehicles/${offline.vehicleId}/refuel/new`);
    const submit = page.getByRole("button", { name: "Registrar abastecimento" });
    await expect(submit).toBeVisible();

    await cortarRede(page);
    await preencherTotal(page, "10000");
    await submit.click();

    await expect(
      page.getByText("Salvo offline — será enviado quando houver internet")
    ).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/vehicles/${offline.vehicleId}$`));
    await expect(page.getByText(/aguardando envio/)).toBeVisible();

    const ids = await idsNaFila(page);
    expect(ids).toHaveLength(1);

    // (b) A rede volta e o evento "online" dispara o runner.
    await religarRede(page);
    await page.evaluate(() => window.dispatchEvent(new Event("online")));

    // A barra some por inteiro (nem "Enviando", nem "aguardando envio") e a
    // fila local esvazia.
    await expect(page.getByText(/aguardando envio|Enviando/)).toHaveCount(0);
    await expect.poll(() => idsNaFila(page)).toEqual([]);
    await expect
      .poll(async () => (await refuelsNoServidor(offline.id)).map((r) => r.id))
      .toEqual(ids);
  });

  test("envio online com item pendente na fila sobe os dois em ordem, sem rejeitar", async ({
    page,
  }) => {
    const { offline } = loadUsers();
    await visitarVeiculo(page, offline.vehicleId!);
    await page.goto(`/vehicles/${offline.vehicleId}/refuel/new`);
    await expect(
      page.getByRole("button", { name: "Registrar abastecimento" })
    ).toBeVisible();

    await cortarRede(page);
    await preencherTotal(page, "10000");
    await page.getByRole("button", { name: "Registrar abastecimento" }).click();
    await expect(page).toHaveURL(new RegExp(`/vehicles/${offline.vehicleId}$`));
    expect(await idsNaFila(page)).toHaveLength(1);

    // Volta ao formulário ainda sem rede (sem evento "online", então o runner
    // automático não roda) e libera o Supabase só antes de enviar.
    await page.goto(`/vehicles/${offline.vehicleId}/refuel/new`);
    await expect(page.getByText("Último: 10.000 km")).toBeVisible();
    await page.getByRole("button", { name: "Parcial" }).click();
    await page.locator("#odometer").fill("150");
    await page.locator("#total-cost").fill("250,00");
    await page.locator("#liters").fill("40");
    await page.getByTestId("refuel-fuel-gasoline").click();
    await religarRede(page);
    await page.getByRole("button", { name: "Registrar abastecimento" }).click();
    await expect(page).toHaveURL(new RegExp(`/vehicles/${offline.vehicleId}$`));

    await expect.poll(async () => (await refuelsNoServidor(offline.id)).length).toBe(2);
    const [primeiro, segundo] = await refuelsNoServidor(offline.id);
    expect(Number(primeiro.odometer)).toBe(10000);
    expect(Number(segundo.odometer)).toBe(10150);
    expect(Number(segundo.km_driven)).toBe(150);
    await expect.poll(() => idsNaFila(page)).toEqual([]);
  });

  // Discriminante: o veículo já está no limite do free. Com o plano tratado
  // como free, o formulário barraria no cliente ("...no plano Grátis"); com o
  // plano desconhecido, o envio chega ao servidor e quem recusa é o trigger.
  test("plano desconhecido offline não vira free: o limite fica com o servidor", async ({
    page,
  }) => {
    const { offline } = loadUsers();
    await seedRefuels(createAdminClient(), offline.id, offline.vehicleId!, 5);
    await visitarVeiculo(page, offline.vehicleId!);
    await removerPlanoDoCache(page, offline.id);

    await cortarRede(page);
    await page.goto(`/vehicles/${offline.vehicleId}/refuel/new`);
    const submit = page.getByRole("button", { name: "Registrar abastecimento" });
    await expect(submit).toBeVisible();
    await preencherTotal(page, "12000");

    await religarRede(page);
    await submit.click();

    await expect(
      page.getByText("Limite de abastecimentos atingido. Faça upgrade para continuar.")
    ).toBeVisible();
    await expect(page.getByText(/Grátis/)).toHaveCount(0);
    await expect(page).toHaveURL(/\/refuel\/new$/);
    expect(await refuelsNoServidor(offline.id)).toHaveLength(5);
    expect(await idsNaFila(page)).toEqual([]);
  });

  test("segundo envio offline em km parcial vira o km digitado após o sync", async ({
    page,
  }) => {
    const { offline } = loadUsers();
    await visitarVeiculo(page, offline.vehicleId!);
    await page.goto(`/vehicles/${offline.vehicleId}/refuel/new`);
    await expect(
      page.getByRole("button", { name: "Registrar abastecimento" })
    ).toBeVisible();

    await cortarRede(page);
    await preencherTotal(page, "10000");
    await page.getByRole("button", { name: "Registrar abastecimento" }).click();
    await expect(page).toHaveURL(new RegExp(`/vehicles/${offline.vehicleId}$`));

    // O pendente vira o "último" do segundo formulário.
    await page.goto(`/vehicles/${offline.vehicleId}/refuel/new`);
    await expect(page.getByText("Último: 10.000 km")).toBeVisible();
    await page.getByRole("button", { name: "Parcial" }).click();
    await page.locator("#odometer").fill("150");
    await page.locator("#total-cost").fill("250,00");
    await page.locator("#liters").fill("40");
    await page.getByTestId("refuel-fuel-gasoline").click();
    await page.getByRole("button", { name: "Registrar abastecimento" }).click();
    await expect(page).toHaveURL(new RegExp(`/vehicles/${offline.vehicleId}$`));
    expect(await idsNaFila(page)).toHaveLength(2);

    await religarRede(page);
    await page.evaluate(() => window.dispatchEvent(new Event("online")));

    await expect.poll(async () => (await refuelsNoServidor(offline.id)).length).toBe(2);
    const [primeiro, segundo] = await refuelsNoServidor(offline.id);
    expect(Number(primeiro.odometer)).toBe(10000);
    expect(Number(segundo.km_driven)).toBe(150);
  });

  test("formulário abre a frio sem rede depois de uma visita online", async ({
    page,
  }) => {
    const { offline } = loadUsers();
    await visitarVeiculo(page, offline.vehicleId!);

    await cortarRede(page);
    await page.goto(`/vehicles/${offline.vehicleId}/refuel/new`);

    await expect(
      page.getByRole("button", { name: "Registrar abastecimento" })
    ).toBeVisible();
    await expect(page.getByText(ERRO_TITULO)).toHaveCount(0);
  });

  // Enfileira um abastecimento offline (hodômetro dado) a partir da tela do veículo.
  async function enfileirarOffline(page: Page, vehicleId: string, odometro: string) {
    await page.goto(`/vehicles/${vehicleId}/refuel/new`);
    const submit = page.getByRole("button", { name: "Registrar abastecimento" });
    await expect(submit).toBeVisible();
    await cortarRede(page);
    await preencherTotal(page, odometro);
    await submit.click();
    await expect(page).toHaveURL(new RegExp(`/vehicles/${vehicleId}$`));
    await expect(page.getByTestId("pending-refuel-row")).toHaveCount(1);
  }

  async function confirmarDescarte(page: Page) {
    await page
      .getByTestId("pending-refuel-row")
      .getByRole("button", { name: "Descartar" })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Descartar" })
      .click();
  }

  test("pendente entra na média do veículo e do dashboard", async ({ page }) => {
    const { offline } = loadUsers();
    await seedRefuel(createAdminClient(), offline.id, offline.vehicleId!);
    await page.goto("/dashboard");
    await expect(page.getByText("Foguete").first()).toBeVisible();
    await visitarVeiculo(page, offline.vehicleId!);
    const media = page.getByText("km/L médio").locator("xpath=..");
    await expect(media).toContainText("—");

    await enfileirarOffline(page, offline.vehicleId!, "10400");

    const row = page.getByTestId("pending-refuel-row");
    await expect(row).toContainText("Pendente");
    await expect(media).toContainText("10.0");

    await page.goto("/dashboard");
    await expect(page.getByText("Foguete").first()).toBeVisible();
    await expect(page.getByText("km/L médio").locator("xpath=..")).toContainText(
      "10.0"
    );
  });

  test("Descartar remove o pendente da tela e da fila, após confirmar", async ({
    page,
  }) => {
    const { offline } = loadUsers();
    await visitarVeiculo(page, offline.vehicleId!);
    await enfileirarOffline(page, offline.vehicleId!, "10000");

    await page
      .getByTestId("pending-refuel-row")
      .getByRole("button", { name: "Descartar" })
      .click();
    // Cancelar não apaga.
    await page.getByRole("dialog").getByRole("button", { name: "Cancelar" }).click();
    await expect(page.getByTestId("pending-refuel-row")).toHaveCount(1);
    expect(await idsNaFila(page)).toHaveLength(1);

    await confirmarDescarte(page);
    await expect(page.getByTestId("pending-refuel-row")).toHaveCount(0);
    await expect.poll(() => idsNaFila(page)).toEqual([]);
  });

  test("rejeição por limite mostra Não sincronizado, upgrade e descartar", async ({
    page,
  }) => {
    const { offline } = loadUsers();
    const admin = createAdminClient();
    await seedRefuels(admin, offline.id, offline.vehicleId!, 4);
    await visitarVeiculo(page, offline.vehicleId!);
    await enfileirarOffline(page, offline.vehicleId!, "12000");

    // O servidor chega a 5 enquanto o item espera na fila.
    await seedRefuel(admin, offline.id, offline.vehicleId!, { odometer: 11600 });
    await religarRede(page);
    await page.evaluate(() => window.dispatchEvent(new Event("online")));

    const row = page.getByTestId("pending-refuel-row");
    await expect(row).toContainText("Não sincronizado");
    // Aviso permanente na barra, com link para o veículo.
    await expect(
      page.getByRole("link", { name: "1 abastecimento não enviado" })
    ).toHaveAttribute("href", `/vehicles/${offline.vehicleId}`);
    await expect(row.getByRole("link", { name: "Fazer upgrade" })).toHaveAttribute(
      "href",
      "/assinatura"
    );
    await expect(row.getByRole("button", { name: "Descartar" })).toBeVisible();

    await confirmarDescarte(page);
    await expect(page.getByTestId("pending-refuel-row")).toHaveCount(0);
  });

  test("falha desconhecida do servidor permite Tentar de novo", async ({ page }) => {
    const { offline } = loadUsers();
    await visitarVeiculo(page, offline.vehicleId!);
    await enfileirarOffline(page, offline.vehicleId!, "10000");

    // Só o insert falha, com um 4xx de verdade (constraint); a consulta do
    // hodômetro anterior e a checagem por id passam. 5xx seria transitório e o
    // item seguiria pendente — ver o teste seguinte.
    await religarRede(page);
    await page.route("**/rest/v1/refuels*", (route) =>
      route.request().method() === "POST"
        ? route.fulfill({
            status: 400,
            contentType: "application/json",
            body: JSON.stringify({ code: "23514", message: "falha simulada" }),
          })
        : route.continue()
    );
    await page.evaluate(() => window.dispatchEvent(new Event("online")));

    const row = page.getByTestId("pending-refuel-row");
    await expect(row).toContainText("Não sincronizado");
    await expect(row).toContainText("Não foi possível enviar");
    expect(await refuelsNoServidor(offline.id)).toHaveLength(0);

    await page.unroute("**/rest/v1/refuels*");
    await row.getByRole("button", { name: "Tentar de novo" }).click();

    await expect(page.getByTestId("pending-refuel-row")).toHaveCount(0);
    await expect.poll(() => idsNaFila(page)).toEqual([]);
    await expect.poll(async () => (await refuelsNoServidor(offline.id)).length).toBe(1);
    await expect(page.getByText("Pendente")).toHaveCount(0);
    await expect(page.getByText("Não sincronizado")).toHaveCount(0);
  });

  test("erro transitório do servidor (503) mantém o item pendente, sem rejeitar", async ({
    page,
  }) => {
    const { offline } = loadUsers();
    await visitarVeiculo(page, offline.vehicleId!);
    await enfileirarOffline(page, offline.vehicleId!, "10000");

    await religarRede(page);
    let posts = 0;
    await page.route("**/rest/v1/refuels*", (route) => {
      if (route.request().method() !== "POST") return route.continue();
      posts++;
      return route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ message: "indisponível" }),
      });
    });
    await page.evaluate(() => window.dispatchEvent(new Event("online")));

    await expect.poll(() => posts).toBeGreaterThan(0);
    const row = page.getByTestId("pending-refuel-row");
    await expect(row).toContainText("Pendente");
    await expect(page.getByText("Não sincronizado")).toHaveCount(0);
    await expect(page.getByText("1 abastecimento aguardando envio.")).toBeVisible();
    expect(await idsNaFila(page)).toHaveLength(1);
  });

  test("erro transitório repetido 5 vezes vira Não sincronizado, com Tentar de novo", async ({
    page,
  }) => {
    const { offline } = loadUsers();
    await visitarVeiculo(page, offline.vehicleId!);
    await enfileirarOffline(page, offline.vehicleId!, "10000");

    await religarRede(page);
    let posts = 0;
    await page.route("**/rest/v1/refuels*", (route) => {
      if (route.request().method() !== "POST") return route.continue();
      posts++;
      return route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ message: "indisponível" }),
      });
    });

    // Cada "online" dispara uma execução; a 5ª resposta transitória do mesmo
    // item o tira do "aguardando envio" eterno.
    for (let n = 1; n <= 5; n++) {
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      await expect.poll(() => posts).toBeGreaterThanOrEqual(n);
      await expect(page.getByText(/Enviando/)).toHaveCount(0);
    }

    const row = page.getByTestId("pending-refuel-row");
    await expect(row).toContainText("Não sincronizado");
    await expect(row).toContainText("Não foi possível enviar");
    await expect(row.getByRole("button", { name: "Tentar de novo" })).toBeVisible();
    await expect(page.getByText(/1 abastecimento não enviado/)).toBeVisible();
    // Nada se perde: o item continua na fila, e nada foi gravado no servidor.
    expect(await idsNaFila(page)).toHaveLength(1);
    expect(await refuelsNoServidor(offline.id)).toHaveLength(0);
  });

  test("sair com item na fila pede confirmação; cancelar mantém a sessão e a fila", async ({
    page,
  }) => {
    const { offline } = loadUsers();
    await visitarVeiculo(page, offline.vehicleId!);
    await enfileirarOffline(page, offline.vehicleId!, "10000");

    await page.getByRole("button", { name: "Menu da conta" }).click();
    await page.getByRole("menuitem", { name: "Sair" }).click();

    await expect(
      page.getByRole("heading", { name: "Sair com abastecimentos não enviados?" })
    ).toBeVisible();
    await expect(
      page.getByText(
        "Você tem 1 abastecimento que ainda não foi enviado. Ele fica guardado neste aparelho e será enviado quando você entrar de novo nesta conta."
      )
    ).toBeVisible();

    // Não confirma a saída: o signOut revogaria a sessão que os outros testes
    // deste arquivo compartilham.
    await page.getByRole("button", { name: "Cancelar" }).click();
    await expect(
      page.getByRole("heading", { name: "Sair com abastecimentos não enviados?" })
    ).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/vehicles/${offline.vehicleId}$`));
    expect(await idsNaFila(page)).toHaveLength(1);
  });
});

test.describe("aviso da novidade — registro sem internet", () => {
  test.use({ storageState: storageStatePath("offline"), hideOfflineNotice: false });

  test("aparece no dashboard e some de vez ao tocar em Entendi", async ({ page }) => {
    await page.goto("/dashboard");

    const aviso = page.getByTestId("offline-notice");
    await expect(aviso).toBeVisible();
    await expect(aviso).toContainText("Novidade: registre sem internet");
    await expect(aviso).toContainText(
      "Sem sinal no posto? Registre o abastecimento mesmo assim: ele fica salvo no aparelho, aparece como Pendente e é enviado sozinho quando a internet voltar."
    );

    await aviso.getByRole("button", { name: "Entendi" }).click();
    await expect(page.getByTestId("offline-notice")).toHaveCount(0);

    await page.reload();
    await expect(page.getByRole("heading", { name: "Seus veículos" })).toBeVisible();
    await expect(page.getByTestId("offline-notice")).toHaveCount(0);
  });

  test("o X também dispensa", async ({ page }) => {
    await page.goto("/dashboard");
    const aviso = page.getByTestId("offline-notice");
    await expect(aviso).toBeVisible();
    await aviso.getByRole("button", { name: "Dispensar" }).click();
    await expect(page.getByTestId("offline-notice")).toHaveCount(0);
  });

  test("depois de 3 sessões o aviso não aparece mais", async ({ page }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem("gasolinha:offline-notice-views", "3");
    });
    await page.goto("/dashboard");

    await expect(page.getByRole("heading", { name: "Seus veículos" })).toBeVisible();
    await expect(page.getByTestId("offline-notice")).toHaveCount(0);
  });
});
