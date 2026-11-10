import { test, expect } from "./helpers/fixtures";
import { storageStatePath } from "./helpers/admin";

// Serial: os testes reaproveitam os mesmos usuários. A marca de dispensado vive
// no localStorage do contexto, que é novo a cada teste, então cada teste começa
// com o usuário ainda não dispensado.
test.describe.configure({ mode: "serial" });

test.use({ showTutorial: true });

test.describe("tutorial de primeiro uso — usuário novo", () => {
  test.use({ storageState: storageStatePath("tutorialNovo") });

  test('usuário novo vê os três passos e "Pular tutorial" não volta no reload', async ({
    page,
  }) => {
    await page.goto("/dashboard");

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Cadastre seu veículo")).toBeVisible();

    await dialog.getByRole("button", { name: "Pular tutorial" }).click();
    await expect(dialog).toHaveCount(0);

    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Nenhum veículo cadastrado" })
    ).toBeVisible();
    // O título pode vir do cache antes do fetch fresco, que é quando o
    // tutorial decide abrir: esperar a rede assentar evita um falso verde.
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("free vê o anúncio de manutenção", async ({ page }) => {
    await page.goto("/dashboard");

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Cadastre seu veículo")).toBeVisible();

    await dialog.getByRole("button", { name: "Próximo" }).click();
    await expect(dialog.getByText("Registre cada abastecimento")).toBeVisible();
    await dialog.getByRole("button", { name: "Próximo" }).click();

    await expect(
      dialog.getByText(
        "Nos planos pagos você ainda pode registrar as manutenções do seu veículo. Gostaria de ver como funciona?"
      )
    ).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Agora não" })).toBeVisible();
    await dialog.getByRole("button", { name: "Ver como funciona" }).click();

    await expect(dialog.getByRole("button", { name: "Concluir" })).toBeVisible();
  });

  test('free: "Agora não" no anúncio fecha o tutorial', async ({ page }) => {
    await page.goto("/dashboard");

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Cadastre seu veículo")).toBeVisible();
    await dialog.getByRole("button", { name: "Próximo" }).click();
    await dialog.getByRole("button", { name: "Próximo" }).click();

    await dialog.getByRole("button", { name: "Agora não" }).click();
    await expect(dialog).toHaveCount(0);

    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Nenhum veículo cadastrado" })
    ).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});

test.describe("tutorial de primeiro uso — formas de fechar", () => {
  test.use({ storageState: storageStatePath("tutorialFechar") });

  test("recarregar com o tutorial aberto não reabre", async ({ page }) => {
    await page.goto("/dashboard");

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Cadastre seu veículo")).toBeVisible();

    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Nenhum veículo cadastrado" })
    ).toBeVisible();
    // O título pode vir do cache antes do fetch fresco, que é quando o
    // tutorial decide abrir: esperar a rede assentar evita um falso verde.
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("fechar com Esc conta como dispensar", async ({ page }) => {
    await page.goto("/dashboard");

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Cadastre seu veículo")).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Nenhum veículo cadastrado" })
    ).toBeVisible();
    // O título pode vir do cache antes do fetch fresco, que é quando o
    // tutorial decide abrir: esperar a rede assentar evita um falso verde.
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("fechar clicando fora do painel conta como dispensar", async ({ page }) => {
    await page.goto("/dashboard");

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Cadastre seu veículo")).toBeVisible();

    await page.mouse.click(10, 10);
    await expect(dialog).toHaveCount(0);

    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Nenhum veículo cadastrado" })
    ).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});

test.describe("tutorial de primeiro uso — pro", () => {
  test.use({ storageState: storageStatePath("tutorialPro") });

  test("pro com veículo e abastecimento vê só manutenção, sem anúncio, com cabeçalho de novidade", async ({
    page,
  }) => {
    await page.goto("/dashboard");

    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByText("Novidade: veja como usar o Gasolinha")
    ).toBeVisible();
    await expect(dialog.getByText("Registre as manutenções")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Agora não" })).toHaveCount(0);
    await expect(dialog.getByText("Cadastre seu veículo")).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: "Concluir" })).toBeVisible();
  });
});

test.describe("tutorial de primeiro uso — menu da conta", () => {
  test.use({
    showTutorial: false,
    storageState: storageStatePath("tutorialPro"),
  });

  test('"Ver tutorial" reabre com todos os passos mesmo depois de dispensado', async ({
    page,
  }) => {
    await page.goto("/dashboard");
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.getByRole("button", { name: "Menu da conta" }).click();
    await page.getByRole("menuitem", { name: "Ver tutorial" }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Cadastre seu veículo")).toBeVisible();
  });
});
