import type { Page } from "@playwright/test";
import { test, expect } from "./helpers/fixtures";
import {
  createAdminClient,
  createTestUser,
  deleteTestUser,
  type TestUser,
} from "./helpers/admin";

// PNG 1x1 válido: o avatar passa por createImageBitmap para virar JPEG
// quadrado, então precisa ser uma imagem de verdade.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

/**
 * Usuário próprio, criado aqui e não no setup: trocar a senha mexe na conta, e
 * um usuário compartilhado quebraria o login de outros specs em paralelo.
 */
let user: TestUser;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  user = await createTestUser(createAdminClient(), "perfil");
});

test.afterAll(async () => {
  if (user) await deleteTestUser(createAdminClient(), user.id);
});

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

test.describe("minha conta: perfil", () => {
  test("edita o nome e ele persiste depois de recarregar", async ({ page }) => {
    await login(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });

    await page.goto("/account");
    await page.getByRole("button", { name: "Editar nome" }).click();
    await page.locator("#profile-name").fill("Motorista Renomeado");
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(page.getByText("Nome atualizado.")).toBeVisible();

    await page.reload();
    await expect(page.getByText("Motorista Renomeado")).toBeVisible();
  });

  test("envia foto, mostra no header e remove", async ({ page }) => {
    await login(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });

    await page.goto("/account");
    await page.getByTestId("avatar-input").setInputFiles({
      name: "eu.png",
      mimeType: "image/png",
      buffer: PNG,
    });
    await expect(page.getByText("Foto atualizada.")).toBeVisible();

    // O header recebe o evento e troca o ícone pela foto do Storage.
    const fotoNoHeader = page
      .getByRole("banner")
      .locator('img[src*="/storage/v1/object/public/avatars/"]');
    await expect(fotoNoHeader).toBeVisible();

    const admin = createAdminClient();
    const { data } = await admin
      .from("profiles")
      .select("avatar_path")
      .eq("id", user.id)
      .single();
    expect(data?.avatar_path).toMatch(new RegExp(`^${user.id}/.+\\.jpg$`));

    await page.getByRole("button", { name: "Remover foto" }).click();
    await expect(page.getByText("Foto removida.")).toBeVisible();
    await expect(fotoNoHeader).toHaveCount(0);
  });
});

test.describe("minha conta: senha", () => {
  test("recusa senha atual errada", async ({ page }) => {
    await login(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });

    await page.goto("/account");
    await page.getByRole("button", { name: "Alterar" }).click();
    await page.locator("#current-password").fill("nao-e-a-senha");
    await page.locator("#new-password").fill("senha-nova-123");
    await page.locator("#confirm-password").fill("senha-nova-123");
    await page.getByRole("button", { name: "Salvar senha" }).click();

    await expect(page.getByText("Senha atual incorreta.")).toBeVisible();
  });

  test("recusa confirmação diferente sem chamar o servidor", async ({ page }) => {
    await login(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });

    await page.goto("/account");
    await page.getByRole("button", { name: "Alterar" }).click();
    await page.locator("#current-password").fill(user.password);
    await page.locator("#new-password").fill("senha-nova-123");
    await page.locator("#confirm-password").fill("senha-nova-124");
    await page.getByRole("button", { name: "Salvar senha" }).click();

    await expect(page.getByText("As senhas não conferem.")).toBeVisible();
  });

  // Por último: muda a senha do usuário deste spec.
  test("troca a senha e entra com a nova", async ({ page, browser, baseURL }) => {
    await login(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });

    const novaSenha = "senha-trocada-e2e-456";
    await page.goto("/account");
    await page.getByRole("button", { name: "Alterar" }).click();
    await page.locator("#current-password").fill(user.password);
    await page.locator("#new-password").fill(novaSenha);
    await page.locator("#confirm-password").fill(novaSenha);
    await page.getByRole("button", { name: "Salvar senha" }).click();
    await expect(page.getByText("Senha alterada.")).toBeVisible();

    // Navegador limpo: a senha antiga não entra mais, a nova sim.
    const fresh = await browser.newContext({ baseURL });
    // Mesmo dublê de service worker do fixture (e2e/helpers/fixtures.ts), que
    // só vale para o contexto padrão do teste.
    await fresh.addInitScript(() => {
      Object.defineProperty(navigator, "serviceWorker", {
        configurable: true,
        get: () => ({
          register: () => new Promise(() => {}),
          addEventListener: () => {},
          removeEventListener: () => {},
        }),
      });
    });
    const outra = await fresh.newPage();
    await login(outra, user.email, user.password);
    await expect(outra.getByText("Email ou senha incorretos.")).toBeVisible();

    await login(outra, user.email, novaSenha);
    await expect(outra).toHaveURL(/\/dashboard/, { timeout: 30_000 });
    await fresh.close();

    user.password = novaSenha;
  });
});

test.describe("esqueci minha senha", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("o login leva à tela e a confirmação não revela se o e-mail existe", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByRole("link", { name: "Esqueci minha senha" }).click();
    await expect(page).toHaveURL(/\/esqueci-senha/);

    // E-mail inexistente: mesma mensagem que um cadastrado receberia. Não usa
    // o do usuário de teste para não disparar e-mail de verdade a cada run.
    const inexistente = `gasolinha-e2e-ninguem-${Date.now()}@example.com`;
    await page.locator("#email").fill(inexistente);
    await page.getByRole("button", { name: "Enviar link" }).click();

    await expect(page.getByRole("status")).toContainText(
      "Se houver uma conta com"
    );
  });

  test("/redefinir-senha sem sessão vai para o login", async ({ page }) => {
    await page.goto("/redefinir-senha");
    await expect(page).toHaveURL(/\/login/);
  });
});
