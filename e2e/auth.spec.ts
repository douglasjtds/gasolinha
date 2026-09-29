import { test, expect } from "./helpers/fixtures";
import { loadUsers, storageStatePath } from "./helpers/admin";

test.describe("autenticação sem sessão", () => {
  // Contexto limpo: sobrescreve qualquer storageState herdado.
  test.use({ storageState: { cookies: [], origins: [] } });

  test("rota protegida sem sessão redireciona para /login", async ({ page }) => {
    await page.goto("/dashboard");

    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole("heading", { name: "Entrar" })).toBeVisible();
  });

  test("senha errada mostra erro em português", async ({ page }) => {
    const { novo } = loadUsers();

    await page.goto("/login");
    await page.locator("#email").fill(novo.email);
    await page.locator("#password").fill("senha-errada-de-proposito");
    await page.getByRole("button", { name: "Entrar" }).click();

    await expect(page.getByText("Email ou senha incorretos.")).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test("login válido chega no dashboard", async ({ page }) => {
    const { novo } = loadUsers();

    await page.goto("/login");
    await page.locator("#email").fill(novo.email);
    await page.locator("#password").fill(novo.password);
    await page.getByRole("button", { name: "Entrar" }).click();

    await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });
    // O usuário "novo" não tem veículo, e o dashboard retorna cedo no estado
    // vazio — sem o h1 "Seus veículos".
    await expect(
      page.getByRole("heading", { name: "Nenhum veículo cadastrado" })
    ).toBeVisible();
  });
});

test.describe("autenticação com sessão", () => {
  test.use({ storageState: storageStatePath("novo") });

  test("/login com sessão redireciona para o dashboard", async ({ page }) => {
    await page.goto("/login");

    await expect(page).toHaveURL(/\/dashboard/);
  });
});
