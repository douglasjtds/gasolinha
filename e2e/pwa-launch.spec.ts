import { test, expect } from "./helpers/fixtures";
import { loadUsers, storageStatePath } from "./helpers/admin";

const LANDING_H1 = "Saiba exatamente quanto seu carro gasta";

/**
 * O app instalado abria sempre na landing, com o botão "Entrar" na cara, mesmo
 * com sessão viva — parecia deslogado. São duas defesas: o `start_url` do
 * manifest (instalações novas) e o redirect client-side em standalone
 * (instalações antigas, já que o iOS congela o manifest na instalação).
 *
 * O Playwright não emula `display-mode: standalone`, então os testes fingem o
 * `navigator.standalone` do Safari — que é justamente o caminho que roda no
 * iOS, e o fallback usado por `getIsStandalone` em lib/pwa.ts.
 */
async function fingirAppInstalado(page: import("@playwright/test").Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "standalone", {
      configurable: true,
      get: () => true,
    });
  });
}

test("o manifest abre o app instalado no dashboard, não na landing", async ({
  request,
}) => {
  const res = await request.get("/manifest.webmanifest");

  expect(res.ok()).toBe(true);
  const manifest = await res.json();
  expect(manifest.start_url).toBe("/dashboard");
});

test.describe("com sessão", () => {
  test.use({ storageState: storageStatePath("novo") });

  test("app instalado que cai na landing vai para o dashboard", async ({
    page,
  }) => {
    await fingirAppInstalado(page);

    await page.goto("/");

    await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });
  });

  test("no navegador a landing continua de pé para quem está logado", async ({
    page,
  }) => {
    await page.goto("/");

    await expect(
      page.getByRole("heading", { name: LANDING_H1 })
    ).toBeVisible();
    // O redirect é assíncrono (lê a sessão antes de decidir); a espera dá
    // tempo dele acontecer, para o teste falhar se acontecer.
    await page.waitForTimeout(2_000);
    await expect(page).toHaveURL(/\/$/);
  });
});

test.describe("logout", () => {
  // Faz o próprio login em vez de herdar o storageState: signOut() é global e
  // revoga o refresh token no servidor, então uma sessão pré-gravada serve uma
  // vez só — em retry ou repeat o teste cairia em /login sem menu "Sair".
  test.use({ storageState: { cookies: [], origins: [] } });

  // Um teste só, e em standalone: é a combinação de risco. Sair no app
  // instalado cai na landing, onde o PwaRedirect roda — se ele ainda lesse a
  // sessão como válida, rebateria o usuário para o dashboard logo depois de
  // ele pedir para sair.
  test("sair no app instalado leva para a landing e fica lá", async ({
    page,
  }) => {
    const { logout } = loadUsers();
    await fingirAppInstalado(page);

    await page.goto("/login");
    await page.locator("#email").fill(logout.email);
    await page.locator("#password").fill(logout.password);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });

    // Escopado no header: o botão do Next.js Dev Tools também é aria-haspopup.
    await page.getByRole("banner").locator('[aria-haspopup="menu"]').click();
    await page.getByRole("menuitem", { name: "Sair" }).click();

    await expect(
      page.getByRole("heading", { name: LANDING_H1 })
    ).toBeVisible();
    await expect(page).toHaveURL(/\/$/);

    // Sem esperar, um rebote do PwaRedirect passaria batido.
    await page.waitForTimeout(2_000);
    await expect(page).toHaveURL(/\/$/);
  });
});

test.describe("sem sessão", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("app instalado sem sessão mostra a landing", async ({ page }) => {
    await fingirAppInstalado(page);

    await page.goto("/");

    await expect(
      page.getByRole("heading", { name: LANDING_H1 })
    ).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
  });
});
