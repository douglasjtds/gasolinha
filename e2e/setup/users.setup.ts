import { test as setup, expect } from "@playwright/test";
import fs from "node:fs";
import {
  AUTH_DIR,
  createAdminClient,
  createTestUser,
  saveUsers,
  seedRefuel,
  seedRefuels,
  seedVehicle,
  storageStatePath,
  type TestUser,
} from "../helpers/admin";

setup.describe.configure({ timeout: 180_000 });

/**
 * Um usuário por preocupação, criado e destruído a cada execução.
 *
 * Usuários dedicados são o que faz a suíte ser idempotente: os limites do plano
 * free (1 veículo, 5 abastecimentos/veículo) são contados do banco por trigger,
 * então dados residuais de um run anterior fariam o próximo cair na tela de
 * upsell. Também elimina dependência de ordem entre specs.
 */
setup("cria e semeia os usuários de teste", async ({ browser, baseURL }) => {
  const admin = createAdminClient();
  fs.mkdirSync(AUTH_DIR, { recursive: true });

  const umAnoNoFuturo = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  const umMesNoPassado = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const users: Record<string, TestUser> = {};

  // free, sem veículo — auth e cadastro de veículo
  users.novo = await createTestUser(admin, "novo");

  // free, 1 veículo, 0 abastecimentos — abastecimento e km/L
  users.comVeiculo = await createTestUser(admin, "comVeiculo");
  users.comVeiculo.vehicleId = await seedVehicle(admin, users.comVeiculo.id);

  // free no limite: 1 veículo + 5 abastecimentos — upsell
  users.noLimite = await createTestUser(admin, "noLimite");
  users.noLimite.vehicleId = await seedVehicle(admin, users.noLimite.id);
  await seedRefuels(admin, users.noLimite.id, users.noLimite.vehicleId, 5);

  // basic: limite de 2 veículos, com 1 usado
  users.basic = await createTestUser(admin, "basic", {
    plan: "basic",
    planExpiresAt: umAnoNoFuturo,
  });
  users.basic.vehicleId = await seedVehicle(admin, users.basic.id);

  // basic vencido: effective_plan tem que rebaixar para free sozinho
  users.expirado = await createTestUser(admin, "expirado", {
    plan: "basic",
    planExpiresAt: umMesNoPassado,
  });
  users.expirado.vehicleId = await seedVehicle(admin, users.expirado.id);

  // pro: abastecimentos ilimitados, para a UI do medidor
  users.pro = await createTestUser(admin, "pro", {
    plan: "pro",
    planExpiresAt: umAnoNoFuturo,
  });
  users.pro.vehicleId = await seedVehicle(admin, users.pro.id);
  await seedRefuels(admin, users.pro.id, users.pro.vehicleId, 1);

  // pro com histórico acima do limite do free (5) — é a forma exata do
  // incidente: quando a consulta de profiles falha e o plano vira "free", a
  // contagem já passou de 5 e a tela de upsell aparece para quem assina.
  // Separado do usuário "pro" de propósito: paid-plans.spec.ts afirma
  // "1 registros" naquele, e os specs rodam em paralelo.
  users.proComHistorico = await createTestUser(admin, "proComHistorico", {
    plan: "pro",
    planExpiresAt: umAnoNoFuturo,
  });
  users.proComHistorico.vehicleId = await seedVehicle(
    admin,
    users.proComHistorico.id
  );
  await seedRefuels(
    admin,
    users.proComHistorico.id,
    users.proComHistorico.vehicleId,
    6
  );

  // free, 1 carro sem GNV + 1 abastecimento base — aviso e abastecimento GNV
  users.gnv = await createTestUser(admin, "gnv");
  users.gnv.vehicleId = await seedVehicle(admin, users.gnv.id);
  await seedRefuel(admin, users.gnv.id, users.gnv.vehicleId);

  // free, sem veículo — logout. Dedicado porque signOut() é global e revoga o
  // refresh token no servidor: deslogar um usuário compartilhado derrubaria a
  // sessão dos specs que rodam em paralelo.
  users.logout = await createTestUser(admin, "logout");

  // pro, 1 veículo — anexos de manutenção (manutenção exige plano pago)
  users.anexos = await createTestUser(admin, "anexos", {
    plan: "pro",
    planExpiresAt: umAnoNoFuturo,
  });
  users.anexos.vehicleId = await seedVehicle(admin, users.anexos.id);

  // free, 1 veículo, 0 abastecimentos — leitura offline. Dedicado porque o
  // spec apaga os abastecimentos a cada teste.
  users.offline = await createTestUser(admin, "offline");
  users.offline.vehicleId = await seedVehicle(admin, users.offline.id);
  // Tutorial de primeiro uso (onboarding-tutorial.spec.ts). A marca de
  // dispensado vive no localStorage do contexto, novo a cada teste, então os
  // três podem ser reaproveitados entre testes do mesmo spec.
  // free, sem veículo — vê os três passos, com o anúncio de manutenção
  users.tutorialNovo = await createTestUser(admin, "tutorialNovo");

  // pro, 1 veículo + 1 abastecimento — vê só o clipe de manutenção
  users.tutorialPro = await createTestUser(admin, "tutorialPro", {
    plan: "pro",
    planExpiresAt: umAnoNoFuturo,
  });
  users.tutorialPro.vehicleId = await seedVehicle(admin, users.tutorialPro.id);
  await seedRefuels(admin, users.tutorialPro.id, users.tutorialPro.vehicleId, 1);

  // free, sem veículo — formas de fechar (Esc, reload com o painel aberto)
  users.tutorialFechar = await createTestUser(admin, "tutorialFechar");

  // pro, 1 moto com odômetro em 15.200 km — "já fiz" a partir do alerta de
  // manutenção vencida. A manutenção com o lembrete vencido é semeada pelo
  // próprio spec a cada teste, porque cada teste registra uma nova.
  users.lembrete = await createTestUser(admin, "lembrete", {
    plan: "pro",
    planExpiresAt: umAnoNoFuturo,
  });
  users.lembrete.vehicleId = await seedVehicle(admin, users.lembrete.id, {
    brand: "Honda",
    model: "CG 160 Fan",
    nickname: "Titanzinha",
    type: "motorcycle",
    fuel_types: ["gasoline"],
  });
  await seedRefuel(admin, users.lembrete.id, users.lembrete.vehicleId, {
    odometer: 14800,
    liters: 10,
    total_cost: 62,
    price_per_liter: 6.2,
    date: "2026-10-20",
  });
  await seedRefuel(admin, users.lembrete.id, users.lembrete.vehicleId, {
    odometer: 15200,
    liters: 10,
    total_cost: 63,
    price_per_liter: 6.3,
    date: "2026-11-01",
    km_driven: 400,
    km_per_liter: 40,
  });

  saveUsers(users);

  // Login pela própria tela, não cookie forjado: a sessão é cookie via
  // @supabase/ssr, fragmentado em chunks base64, e reproduzir isso à mão em
  // Node é frágil. De quebra, exercita o caminho real.
  for (const user of Object.values(users)) {
    const context = await browser.newContext({ baseURL });
    // Mesmo dublê de service worker dos specs (ver e2e/helpers/fixtures.ts):
    // evita o reload em controllerchange no meio do login.
    await context.addInitScript(() => {
      Object.defineProperty(navigator, "serviceWorker", {
        configurable: true,
        get: () => ({
          register: () => new Promise(() => {}),
          addEventListener: () => {},
          removeEventListener: () => {},
        }),
      });
    });
    const page = await context.newPage();

    await page.goto("/login");
    await page.locator("#email").fill(user.email);
    await page.locator("#password").fill(user.password);
    await page.getByRole("button", { name: "Entrar" }).click();

    await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });

    await context.storageState({ path: storageStatePath(user.role) });
    await context.close();
  }
});
