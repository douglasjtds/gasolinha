import type { Page } from "@playwright/test";
import { test, expect } from "./helpers/fixtures";
import { createAdminClient, loadUsers, storageStatePath } from "./helpers/admin";

// Serial: os testes compartilham o usuário "lembrete" e cada um zera e
// semeia de novo as manutenções dele.
test.describe.configure({ mode: "serial" });

/**
 * Manutenção antiga com a troca de óleo vencida por km: meta 15.000, odômetro
 * atual 15.200 (abastecimentos semeados no setup). Só km, sem data, para o
 * teste não depender do dia em que roda.
 */
async function semearLembreteVencido(userId: string, vehicleId: string) {
  const admin = createAdminClient();
  const del = await admin.from("maintenances").delete().eq("user_id", userId);
  if (del.error) throw new Error(del.error.message);

  const ins = await admin.from("maintenances").insert({
    user_id: userId,
    vehicle_id: vehicleId,
    types: ["oil_change"],
    date: "2026-05-01",
    odometer: 12000,
    total_cost: 180,
    reminders: { oil_change: { odometer: 15000, date: null } },
  });
  if (ins.error) throw new Error(ins.error.message);
}

const cartaoDeAlerta = (page: Page) =>
  page.getByRole("alert").filter({ hasText: "Já fez? Toque no lembrete" });

/**
 * Do alerta vencido até salvar a nova troca de óleo com o próximo lembrete
 * mil km à frente — o fluxo exato relatado.
 */
async function registrarTrocaPeloAlerta(page: Page, vehicleId: string) {
  await page.goto(`/vehicles/${vehicleId}`);

  const alerta = cartaoDeAlerta(page);
  await expect(alerta).toContainText("Manutenção vencida");
  await alerta.getByRole("button", { name: /Próxima troca de óleo/ }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Já fez a troca de óleo?");
  await dialog.getByRole("button", { name: "Registrar manutenção" }).click();

  await expect(page).toHaveURL(/\/maintenance\/new\?type=oil_change/);
  await page.locator("#odometer").fill("15200");
  await page.locator("#total-cost").fill("120,00");
  await page.locator("#oil-next-odometer").fill("16200");
  await page.getByRole("button", { name: "Registrar manutenção" }).click();
}

test.describe("registrar manutenção a partir do alerta vencido", () => {
  test.use({ storageState: storageStatePath("lembrete") });

  test.beforeEach(async () => {
    const { lembrete } = loadUsers();
    await semearLembreteVencido(lembrete.id, lembrete.vehicleId!);
  });

  test("o alerta antigo some depois de salvar", async ({ page }) => {
    const { lembrete } = loadUsers();
    await registrarTrocaPeloAlerta(page, lembrete.vehicleId!);

    await expect(page.getByText("Manutenção registrada!")).toBeVisible();
    await expect(page).toHaveURL(/tab=maintenance/);
    // Próximo lembrete a 1.000 km: fora da janela de aviso (500 km), então
    // não sobra alerta nenhum.
    await expect(cartaoDeAlerta(page)).toHaveCount(0);

    await page.reload();
    await expect(page.getByRole("tab", { name: /Manutenções/ })).toBeVisible();
    await expect(cartaoDeAlerta(page)).toHaveCount(0);
  });

  test("o alerta antigo some mesmo se a rede cair logo depois de salvar", async ({
    page,
  }) => {
    const { lembrete } = loadUsers();

    // 4G instável: o INSERT chega ao banco, mas as leituras seguintes
    // (a tela do veículo recarregando a lista) falham.
    let insertFeito = false;
    page.on("response", (res) => {
      if (
        res.request().method() === "POST" &&
        res.url().includes("/rest/v1/maintenances") &&
        res.ok()
      ) {
        insertFeito = true;
      }
    });
    await page.route("**/rest/v1/**", (route) =>
      insertFeito && route.request().method() === "GET"
        ? route.abort("internetdisconnected")
        : route.continue()
    );

    await registrarTrocaPeloAlerta(page, lembrete.vehicleId!);

    await expect(page.getByText("Manutenção registrada!")).toBeVisible();
    await expect(page).toHaveURL(/tab=maintenance/);
    await expect(page.getByText("CG 160 Fan")).toBeVisible();
    await expect(cartaoDeAlerta(page)).toHaveCount(0);
  });
});
