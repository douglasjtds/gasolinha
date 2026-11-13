import { test, expect, type Browser, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import fs from "node:fs";
import path from "node:path";
import { tutorialDismissedKey } from "@/lib/tutorial";
import {
  createAdminClient,
  createTestUser,
  deleteTestUser,
  seedVehicle,
  type Plan,
  type TestUser,
} from "../helpers/admin";
import { slowFill, spotlight, spotlightClick } from "./spotlight";

/**
 * Grava os clipes do tutorial de primeiro uso (`pnpm tutorial:record`).
 *
 * Um teste por clipe, cada um com usuário e contexto próprios: o vídeo nativo
 * do Playwright é um por página, e começar de um contexto limpo dá um clipe
 * sem rastro do anterior. Os .webm brutos vão para e2e/tutorial/.raw e o
 * scripts/encode-tutorial.mjs gera os arquivos finais em public/tutorial.
 */

const RAW_DIR = path.join(__dirname, ".raw");
const VIEWPORT = { width: 375, height: 812 };
/** Tempo parado no resultado, ao fim do clipe. */
const PAUSA_FINAL_MS = 1800;

// Criado sob demanda, não no carregamento do módulo: `--list` não deve exigir
// a service role key.
let adminClient: SupabaseClient | undefined;
const admin = () => (adminClient ??= createAdminClient());
const criados: string[] = [];

test.beforeAll(() => {
  fs.mkdirSync(RAW_DIR, { recursive: true });
});

// Roda mesmo com teste falhando: usuário de teste que sobra se acumula no
// projeto de dev (ver sweepOrphanTestUsers).
test.afterAll(async () => {
  const falhas: string[] = [];
  for (const id of criados) {
    try {
      await deleteTestUser(admin(), id);
    } catch (erro) {
      falhas.push(`${id}: ${String(erro)}`);
    }
  }
  if (falhas.length > 0) {
    throw new Error(`Usuários de teste não apagados:\n${falhas.join("\n")}`);
  }
});

async function novoUsuario(role: string, plan: Plan = "free"): Promise<TestUser> {
  const umAnoNoFuturo = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  const user = await createTestUser(admin(), `tutorial-${role}`, {
    plan,
    planExpiresAt: plan === "free" ? undefined : umAnoNoFuturo,
  });
  criados.push(user.id);
  return user;
}

/** Mesmo dublê de service worker de e2e/helpers/fixtures.ts. */
function stubServiceWorker() {
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    get: () => ({
      register: () => new Promise(() => {}),
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  });
}

/**
 * Login num contexto sem gravação (o login não entra no clipe), depois um
 * contexto novo, gravando, com a sessão herdada e tudo que cobriria a tela
 * dispensado: banner de instalação, avisos de GNV e de resumo de seleção e o
 * próprio tutorial.
 */
async function abrirGravando(
  browser: Browser,
  baseURL: string,
  user: TestUser,
  clipe: string,
  roteiro: (page: Page, pronto: () => void) => Promise<void>
): Promise<void> {
  const loginContext = await browser.newContext({ baseURL, viewport: VIEWPORT });
  await loginContext.addInitScript(stubServiceWorker);
  const loginPage = await loginContext.newPage();
  await loginPage.goto("/login");
  await loginPage.locator("#email").fill(user.email);
  await loginPage.locator("#password").fill(user.password);
  await loginPage.getByRole("button", { name: "Entrar" }).click();
  await expect(loginPage).toHaveURL(/\/dashboard/, { timeout: 30_000 });
  const storageState = await loginContext.storageState();
  await loginContext.close();

  const context = await browser.newContext({
    baseURL,
    viewport: VIEWPORT,
    storageState,
    recordVideo: { dir: RAW_DIR, size: VIEWPORT },
  });
  await context.addInitScript(stubServiceWorker);
  await context.addInitScript((chaveTutorial) => {
    try {
      window.localStorage.setItem("gasolinha:odometer-input-mode", "total");
      window.localStorage.setItem(
        "gasolinha:install-prompt-dismissed",
        String(Date.now())
      );
      window.localStorage.setItem("gasolinha:gnv-notice-done", String(Date.now()));
      window.localStorage.setItem(
        "gasolinha:selection-summary-notice-done",
        String(Date.now())
      );
      window.localStorage.setItem(chaveTutorial, "1");
    } catch {
      // localStorage bloqueado não deve derrubar a gravação.
    }
    // Nada de ambiente de dev num clipe público: a faixa "Ambiente de testes"
    // (components/environment-badge.tsx, seletor pelo link para o site
    // oficial) e o indicador do `next dev` (<nextjs-portal>). Escondidos por
    // CSS injetado aqui, sem mexer no app.
    document.addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = [
        'div:has(> span > a[href="https://www.gasolinha.com.br"]) { display: none !important; }',
        "nextjs-portal { display: none !important; }",
      ].join("\n");
      document.head.appendChild(style);
    });
  }, tutorialDismissedKey(user.id));

  // O vídeo começa junto com a página, ainda no spinner do primeiro
  // carregamento. O roteiro chama `pronto()` quando a tela inicial terminou de
  // carregar, e o encoder corta o clipe a partir desse instante.
  const comeco = Date.now();
  let inicioS = 0;
  const pronto = () => {
    inicioS = (Date.now() - comeco) / 1000;
  };

  const page = await context.newPage();
  const video = page.video();
  let gravou = false;
  try {
    // spotlightClick limpa o próprio destaque; um spotlight solto no fim do
    // roteiro (clipe de consumo) fica aceso durante a pausa final.
    await roteiro(page, pronto);
    await page.waitForTimeout(PAUSA_FINAL_MS);
    gravou = true;
  } finally {
    await context.close();
    // Clipe que falhou no meio não serve: não sobrescreve o bom anterior.
    if (video && gravou) {
      await video.saveAs(path.join(RAW_DIR, `${clipe}.webm`));
      fs.writeFileSync(
        path.join(RAW_DIR, `${clipe}.json`),
        JSON.stringify({ inicioS })
      );
    }
    // saveAs copia; o original de nome aleatório só ocuparia espaço.
    await video?.delete();
  }
}

test("veiculo", async ({ browser, baseURL }) => {
  const user = await novoUsuario("veiculo");

  await abrirGravando(browser, baseURL!, user, "veiculo", async (page, pronto) => {
    await page.goto("/dashboard");
    const cadastrar = page.getByRole("button", { name: "Cadastrar veículo" });
    await expect(cadastrar).toBeVisible();
    pronto();
    await spotlightClick(page, cadastrar);

    // Mesmo nome do botão do dashboard, agora o submit do formulário. A página
    // mostra só um spinner enquanto checa o limite do plano.
    await expect(page).toHaveURL(/\/vehicles\/new/);
    const submit = page.getByRole("button", { name: "Cadastrar veículo" });
    await expect(submit).toBeVisible();

    await slowFill(page.locator("#vehicle-model"), "Onix 1.0");
    await spotlightClick(page, page.getByTestId("vehicle-type-car"));
    await spotlightClick(page, submit);

    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole("heading", { name: "Onix 1.0" })).toBeVisible();
  });
});

test("abastecimento", async ({ browser, baseURL }) => {
  const user = await novoUsuario("abastecimento");
  const vehicleId = await seedVehicle(admin(), user.id);

  await abrirGravando(browser, baseURL!, user, "abastecimento", async (page, pronto) => {
    await page.goto("/dashboard");
    const novo = page.getByRole("button", { name: "Novo abastecimento" });
    await expect(novo).toBeVisible();
    pronto();
    await spotlightClick(page, novo);

    const submit = page.getByRole("button", { name: "Registrar abastecimento" });
    await expect(submit).toBeVisible();

    // Ordem do formulário: valor vem antes de litros.
    await slowFill(page.locator("#odometer"), "10000");
    await slowFill(page.locator("#total-cost"), "240,00");
    await slowFill(page.locator("#liters"), "40");
    await spotlightClick(page, page.getByTestId("refuel-fuel-gasoline"));
    await spotlightClick(page, submit);

    await expect(page).toHaveURL(new RegExp(`/vehicles/${vehicleId}$`));
  });
});

test("manutencao", async ({ browser, baseURL }) => {
  // Manutenção exige plano pago.
  const user = await novoUsuario("manutencao", "pro");
  const vehicleId = await seedVehicle(admin(), user.id);

  await abrirGravando(browser, baseURL!, user, "manutencao", async (page, pronto) => {
    await page.goto("/dashboard");
    const card = page.locator(`a[href="/vehicles/${vehicleId}"]`);
    await expect(card).toBeVisible();
    pronto();
    await spotlightClick(page, card);

    const aba = page.getByRole("tab", { name: "Manutenções" });
    await expect(aba).toBeVisible();
    await spotlightClick(page, aba);

    const nova = page.getByRole("button", { name: "Nova manutenção" });
    await expect(nova).toBeVisible();
    await spotlightClick(page, nova);

    const submit = page.getByRole("button", { name: "Registrar manutenção" });
    await expect(submit).toBeVisible();

    await slowFill(page.locator("#odometer"), "20000");
    await slowFill(page.locator("#total-cost"), "300,00");
    await spotlightClick(page, submit);

    await expect(page.getByText("Manutenção registrada!")).toBeVisible();
  });
});

test("consumo", async ({ browser, baseURL }) => {
  const user = await novoUsuario("consumo");
  const vehicleId = await seedVehicle(admin(), user.id);
  // Dois abastecimentos com datas diferentes: o segundo já tem km/L, a média
  // aparece, e a ordem por data deixa o card de "km registrados" preenchido
  // (com a mesma data a ordem fica indefinida e o card mostra "—").
  const { error } = await admin()
    .from("refuels")
    .insert([
      {
        user_id: user.id,
        vehicle_id: vehicleId,
        odometer: 10000,
        liters: 40,
        total_cost: 240,
        fuel_type: "gasoline",
        price_per_liter: 6,
        date: "2026-10-01",
        km_per_liter: null,
        km_driven: null,
      },
      {
        user_id: user.id,
        vehicle_id: vehicleId,
        odometer: 10420,
        liters: 35,
        total_cost: 210,
        fuel_type: "gasoline",
        price_per_liter: 6,
        date: "2026-10-15",
        km_per_liter: 12,
        km_driven: 420,
      },
    ]);
  if (error) throw new Error(`Falha ao semear abastecimentos: ${error.message}`);

  await abrirGravando(browser, baseURL!, user, "consumo", async (page, pronto) => {
    await page.goto("/dashboard");
    const card = page.locator(`a[href="/vehicles/${vehicleId}"]`);
    await expect(card).toBeVisible();
    pronto();
    await spotlightClick(page, card);

    // O card de média km/L é o Card de estatística com o ícone Gauge.
    const media = page
      .locator('[data-slot="card"]')
      .filter({ has: page.locator("svg.lucide-gauge") });
    await expect(media).toBeVisible();
    await spotlight(page, media);
  });
});
