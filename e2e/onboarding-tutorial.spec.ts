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

  test("free vê a manutenção tocando direto, marcada como dos planos pagos", async ({
    page,
  }) => {
    await page.goto("/dashboard");

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Cadastre seu veículo")).toBeVisible();

    await dialog.getByRole("button", { name: "Próximo" }).click();
    await expect(dialog.getByText("Registre cada abastecimento")).toBeVisible();
    await dialog.getByRole("button", { name: "Próximo" }).click();

    await expect(dialog.getByText("Planos pagos", { exact: true })).toBeVisible();
    await expect(
      dialog.getByText(
        "Só nos planos pagos: registre as manutenções do seu veículo e receba lembretes de troca de óleo, pneus e revisões."
      )
    ).toBeVisible();
    // Sem pergunta antes: o vídeo já está montado, como nos outros passos.
    await expect(dialog.locator("video")).toHaveCount(1);
    await expect(dialog.getByRole("button", { name: "Concluir" })).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "Conhecer os planos" })
    ).toBeVisible();
  });

  test('"Voltar" retorna ao passo anterior e não existe no primeiro', async ({
    page,
  }) => {
    await page.goto("/dashboard");

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Cadastre seu veículo")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Voltar" })).toHaveCount(0);

    await dialog.getByRole("button", { name: "Próximo" }).click();
    await expect(dialog.getByText("Registre cada abastecimento")).toBeVisible();

    await dialog.getByRole("button", { name: "Voltar" }).click();
    await expect(dialog.getByText("Cadastre seu veículo")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Voltar" })).toHaveCount(0);
  });

  test('free: "Conhecer os planos" leva para /account e fecha o tutorial', async ({
    page,
  }) => {
    await page.goto("/dashboard");

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Cadastre seu veículo")).toBeVisible();
    await dialog.getByRole("button", { name: "Próximo" }).click();
    await dialog.getByRole("button", { name: "Próximo" }).click();

    await dialog.getByRole("button", { name: "Conhecer os planos" }).click();
    await expect(page).toHaveURL(/\/account/);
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
    await expect(
      dialog.getByRole("button", { name: "Conhecer os planos" })
    ).toHaveCount(0);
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
