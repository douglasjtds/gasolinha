import { test, expect } from "./helpers/fixtures";
import type { Browser, BrowserContext, Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { TUTORIAL_DISMISSED_PREFIX } from "@/lib/tutorial";
import { ATTACHMENTS_BUCKET } from "@/lib/maintenance-attachments";
import {
  createAdminClient,
  createTestUser,
  deleteTestUser,
  seedMaintenance,
  seedRefuels,
  seedVehicle,
  type TestUser,
} from "./helpers/admin";

/**
 * Fluxo completo de transferência de propriedade, pela UI: o vendedor gera o
 * código, o comprador deslogado cai no login e volta para o resumo, aceita, e
 * os dois lados enxergam o resultado.
 *
 * Usuários próprios, criados e apagados aqui: o aceite vende um veículo e cria
 * outro na conta do comprador. Serial: o teste N usa o estado do N-1.
 */

test.describe.configure({ mode: "serial", timeout: 120_000 });

const FUTURO = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);

let admin: SupabaseClient;
const criados: TestUser[] = [];
const contextos: BrowserContext[] = [];

let vendedor: TestUser; // pro: 3 veículos
let comprador: TestUser; // free, sem veículo
let terceiro: TestUser; // free, já com 1 veículo (sem vaga)

let veiculoVendido: string;
let veiculoParaTerceiro: string;
let veiculoCancelado: string;

let codigo: string;
let veiculoRecebido: string;

/** Contexto com o mesmo isolamento de flake do fixture `preparedPage`. */
async function novoContexto(browser: Browser): Promise<BrowserContext> {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
  await context.addInitScript((prefixo) => {
    const getItem = Storage.prototype.getItem;
    Storage.prototype.getItem = function (chave: string) {
      if (String(chave).startsWith(prefixo)) return "1";
      return getItem.call(this, chave);
    };
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      get: () => ({
        register: () => new Promise(() => {}),
        addEventListener: () => {},
        removeEventListener: () => {},
      }),
    });
    try {
      window.localStorage.setItem("gasolinha:odometer-input-mode", "total");
      window.localStorage.setItem("gasolinha:install-prompt-dismissed", String(Date.now()));
      window.localStorage.setItem("gasolinha:gnv-notice-done", String(Date.now()));
    } catch {
      // localStorage bloqueado não deve derrubar o teste.
    }
  }, TUTORIAL_DISMISSED_PREFIX);
  contextos.push(context);
  return context;
}

async function entrar(page: Page, user: TestUser) {
  await page.locator("#email").fill(user.email);
  await page.locator("#password").fill(user.password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

/** Abre o diálogo de transferência do veículo e gera o código (já logado). */
async function gerarCodigo(page: Page, vehicleId: string, notasFiscais = false) {
  await page.goto(`/vehicles/${vehicleId}`);
  await page.getByRole("button", { name: "Transferir veículo" }).click();
  const dialog = page.getByRole("dialog");
  if (notasFiscais) await dialog.getByRole("checkbox", { name: "Notas fiscais" }).click();
  await dialog.getByRole("button", { name: "Gerar código" }).click();
  const texto = await dialog.getByTestId("transfer-code").innerText();
  return texto.replace(/[^A-Za-z0-9]/g, "");
}

test.beforeAll(async () => {
  admin = createAdminClient();

  vendedor = await createTestUser(admin, "ui-vendedor", { plan: "pro", planExpiresAt: FUTURO });
  criados.push(vendedor);
  comprador = await createTestUser(admin, "ui-comprador");
  criados.push(comprador);
  terceiro = await createTestUser(admin, "ui-terceiro");
  criados.push(terceiro);
  await seedVehicle(admin, terceiro.id, { model: "Veiculo do Terceiro" });

  veiculoVendido = await seedVehicle(admin, vendedor.id, { model: "Argo Vendido", nickname: null });
  veiculoParaTerceiro = await seedVehicle(admin, vendedor.id, { model: "Argo Terceiro", nickname: null });
  veiculoCancelado = await seedVehicle(admin, vendedor.id, { model: "Argo Cancelado", nickname: null });

  // 3 abastecimentos (10000, 10400, 10800 km), 2 manutenções com lembrete, 1 anexo.
  await seedRefuels(admin, vendedor.id, veiculoVendido, 3);
  const lembrete = { oil_change: { odometer: 20000, date: null } };
  const manutencaoId = await seedMaintenance(admin, vendedor.id, veiculoVendido, {
    odometer: 10000,
    reminders: lembrete,
  });
  await seedMaintenance(admin, vendedor.id, veiculoVendido, {
    odometer: 10500,
    date: "2026-02-01",
    reminders: lembrete,
  });
  const origem = `${vendedor.id}/${manutencaoId}/semente.pdf`;
  const upload = await admin.storage
    .from(ATTACHMENTS_BUCKET)
    .upload(origem, new Blob(["%PDF-1.4 teste"], { type: "application/pdf" }), {
      contentType: "application/pdf",
    });
  if (upload.error) throw new Error(`Falha ao subir anexo: ${upload.error.message}`);
  const { error } = await admin.from("maintenance_attachments").insert({
    maintenance_id: manutencaoId,
    user_id: vendedor.id,
    storage_path: origem,
    file_name: "nota.pdf",
    mime_type: "application/pdf",
    size_bytes: 14,
  });
  if (error) throw new Error(`Falha ao semear anexo: ${error.message}`);
});

test.afterAll(async () => {
  for (const c of contextos) await c.close().catch(() => {});
  for (const user of criados) await deleteTestUser(admin, user.id).catch(() => {});
});

test("vendedor gera o código; comprador deslogado passa pelo login e vê o resumo", async ({
  browser,
}) => {
  const vendedorPage = await (await novoContexto(browser)).newPage();
  await vendedorPage.goto("/login");
  await entrar(vendedorPage, vendedor);
  await expect(vendedorPage).toHaveURL(/\/dashboard/);

  codigo = await gerarCodigo(vendedorPage, veiculoVendido, true);
  expect(codigo).toMatch(/^[A-Za-z0-9]{8}$/);

  const compradorPage = await (await novoContexto(browser)).newPage();
  await compradorPage.goto(`/transferir/${codigo}`);
  await expect(compradorPage).toHaveURL(/\/login\?next=/);
  expect(decodeURIComponent(new URL(compradorPage.url()).searchParams.get("next")!)).toBe(
    `/transferir/${codigo}`
  );

  await entrar(compradorPage, comprador);
  await expect(compradorPage).toHaveURL(new RegExp(`/transferir/${codigo}$`));
  await expect(compradorPage.getByText("3 abastecimentos · 2 manutenções · 1 nota")).toBeVisible();
  await expect(compradorPage.getByRole("heading", { name: "Argo Vendido" })).toBeVisible();

  // Aceita na mesma sessão do comprador.
  await compradorPage.getByRole("button", { name: "Aceitar veículo" }).click();
  await expect(compradorPage).toHaveURL(/\/vehicles\/[0-9a-f-]{36}$/);
  veiculoRecebido = compradorPage.url().split("/vehicles/")[1];
  expect(veiculoRecebido).not.toBe(veiculoVendido);

  // Itens herdados: badge, sem editar, "Valor não informado".
  await expect(compradorPage.getByText("Dono anterior")).toHaveCount(3);
  await expect(compradorPage.getByText("Valor não informado")).toHaveCount(3);
  await expect(compradorPage.getByText("Editar", { exact: true })).toHaveCount(0);

  // Plano Grátis (limite 0 de manutenção): a seção aparece por causa das herdadas.
  await compradorPage.getByRole("tab", { name: /Manutenções/ }).click();
  await expect(compradorPage.getByText("Dono anterior")).toHaveCount(2);
  await expect(compradorPage.getByText("Valor não informado")).toHaveCount(2);
  await expect(compradorPage.getByText("Editar", { exact: true })).toHaveCount(0);
});

test("comprador registra abastecimento próprio sem estourar o limite e o km/L parte do herdado", async ({
  browser,
}) => {
  const page = await (await novoContexto(browser)).newPage();
  await page.goto("/login");
  await entrar(page, comprador);
  await expect(page).toHaveURL(/\/dashboard/);

  await page.goto(`/vehicles/${veiculoRecebido}/refuel/new`);
  // Tela de upsell significaria que o herdado contou no limite.
  await expect(page.getByRole("button", { name: "Registrar abastecimento" })).toBeVisible();

  // 400 km desde o último herdado (10800) / 40 L = 10 km/L.
  await page.locator("#odometer").fill("11200");
  await page.locator("#total-cost").fill("240,00");
  await page.locator("#liters").fill("40");
  await page.getByTestId("refuel-fuel-gasoline").click();
  await page.getByRole("button", { name: "Registrar abastecimento" }).click();
  await expect(page.getByText("Abastecimento registrado!")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/vehicles/${veiculoRecebido}$`));

  const { data, error } = await admin
    .from("refuels")
    .select("km_per_liter, km_driven")
    .eq("vehicle_id", veiculoRecebido)
    .eq("odometer", 11200)
    .single();
  expect(error).toBeNull();
  expect(Number(data!.km_per_liter)).toBeCloseTo(10, 1);
  expect(Number(data!.km_driven)).toBe(400);

  // Contador da tela do veículo e da conta ignoram os 3 herdados: 1 de 5.
  await expect(page.getByText("1 de 5")).toBeVisible();
  await page.goto("/account");
  const linha = page.locator("div", { hasText: "Argo Vendido" }).filter({ hasText: /de 5$/ }).last();
  await expect(linha).toContainText("1 de 5");
});

test("vendedor vê o veículo antigo vendido e somente leitura, fora do dashboard", async ({
  browser,
}) => {
  const page = await (await novoContexto(browser)).newPage();
  await page.goto("/login");
  await entrar(page, vendedor);
  await expect(page).toHaveURL(/\/dashboard/);

  // Os outros dois veículos seguem listados: a lista carregou.
  await expect(page.getByText("Argo Terceiro")).toBeVisible();
  await expect(page.getByText("Argo Vendido")).toHaveCount(0);

  // A conta lista o vendido, com link para a cópia somente leitura.
  await page.goto("/account");
  await expect(page.getByRole("heading", { name: "Vendidos" })).toBeVisible();
  const linkVendido = page.getByRole("link", { name: /Argo Vendido/ });
  await expect(linkVendido).toContainText(/Vendido em \d{2}\/\d{2}\/\d{4}/);
  await linkVendido.click();
  await expect(page).toHaveURL(new RegExp(`/vehicles/${veiculoVendido}`));
  await expect(page.getByText(/Vendido em \d{2}\/\d{2}\/\d{4}/)).toBeVisible();
  await expect(page.getByRole("link", { name: /Novo abastecimento/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Transferir veículo" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Editar veículo" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Excluir veículo" })).toHaveCount(0);
  await expect(page.getByText("Editar", { exact: true })).toHaveCount(0);
});

test("comprador sem vaga de veículo vê o upsell ao aceitar", async ({ browser }) => {
  const vendedorPage = await (await novoContexto(browser)).newPage();
  await vendedorPage.goto("/login");
  await entrar(vendedorPage, vendedor);
  await expect(vendedorPage).toHaveURL(/\/dashboard/);
  const codigoTerceiro = await gerarCodigo(vendedorPage, veiculoParaTerceiro);

  const page = await (await novoContexto(browser)).newPage();
  await page.goto(`/transferir/${codigoTerceiro}`);
  await expect(page).toHaveURL(/\/login\?next=/);
  await entrar(page, terceiro);
  await expect(page).toHaveURL(new RegExp(`/transferir/${codigoTerceiro}$`));
  await page.getByRole("button", { name: "Aceitar veículo" }).click();
  await expect(
    page.getByRole("heading", { name: "Você atingiu o limite de veículos" })
  ).toBeVisible();
});

test("código cancelado pelo vendedor aparece como expirado para o comprador", async ({
  browser,
}) => {
  const vendedorPage = await (await novoContexto(browser)).newPage();
  await vendedorPage.goto("/login");
  await entrar(vendedorPage, vendedor);
  await expect(vendedorPage).toHaveURL(/\/dashboard/);
  const codigoCancelado = await gerarCodigo(vendedorPage, veiculoCancelado);

  await vendedorPage.getByRole("button", { name: "Cancelar transferência" }).click();
  await expect(vendedorPage.getByText("Transferência cancelada.")).toBeVisible();

  const page = await (await novoContexto(browser)).newPage();
  await page.goto("/login");
  await entrar(page, comprador);
  await expect(page).toHaveURL(/\/dashboard/);
  await page.goto(`/transferir/${codigoCancelado}`);
  await expect(
    page.getByText("Este código expirou ou já foi usado", { exact: false })
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Aceitar veículo" })).toHaveCount(0);
});
