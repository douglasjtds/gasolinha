import { test, expect } from "./helpers/fixtures";

test.describe("página 404", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("rota inexistente mostra a 404 personalizada", async ({ page }) => {
    const response = await page.goto("/rota-que-nao-existe");

    expect(response?.status()).toBe(404);
    await expect(
      page.getByRole("heading", { name: "Eita, acabou a gasolina!" })
    ).toBeVisible();

    await page.getByRole("button", { name: "Voltar pro posto" }).click();
    await expect(page).toHaveURL(/\/$/);
  });
});
