import { defineConfig, devices } from "@playwright/test";
import path from "node:path";

// Os testes precisam das mesmas credenciais do app (NEXT_PUBLIC_SUPABASE_*) e,
// para semear e limpar usuários, do SUPABASE_SERVICE_ROLE_KEY. Tudo vive no
// .env.local, que o Next carrega sozinho mas o Playwright não.
try {
  process.loadEnvFile(path.join(__dirname, ".env.local"));
} catch {
  // Ausente é problema do setup, não da config — ele falha com mensagem clara.
}

// Trava: o setup cria e APAGA usuários com a service role, então os testes só
// podem rodar contra o Supabase de dev. O loadEnvFile acima não sobrescreve
// variável já exportada no shell, logo o .env.local sozinho não garante isso.
// Allowlist (não denylist): qualquer projeto que não seja o de dev é barrado.
const DEV_SUPABASE_HOST = "srhxjndjehppknaxhdsm.supabase.co";
{
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  let host: string | undefined;
  try {
    host = supabaseUrl ? new URL(supabaseUrl).hostname : undefined;
  } catch {
    host = undefined;
  }
  if (host !== DEV_SUPABASE_HOST) {
    throw new Error(
      `E2E bloqueado: NEXT_PUBLIC_SUPABASE_URL aponta para "${supabaseUrl ?? "(ausente)"}", ` +
        `mas os testes só rodam contra o Supabase de dev (${DEV_SUPABASE_HOST}).\n` +
        "Confira o .env.local e se não há NEXT_PUBLIC_SUPABASE_URL exportada no shell."
    );
  }
}

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

export const AUTH_DIR = path.join(__dirname, "e2e", ".auth");

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? "list" : [["list"], ["html", { open: "never" }]],

  // Generoso de propósito: rodando contra `next dev`, a primeira visita a cada
  // rota paga a compilação sob demanda.
  expect: { timeout: 10_000 },
  timeout: 60_000,

  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },

  projects: [
    {
      name: "setup",
      testMatch: /setup\/users\.setup\.ts/,
      teardown: "cleanup",
    },
    {
      name: "cleanup",
      testMatch: /setup\/users\.teardown\.ts/,
    },
    {
      name: "chromium",
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        // O app é mobile-first (design a 375px, ver CLAUDE.md).
        viewport: { width: 375, height: 812 },
        isMobile: false,
      },
      testIgnore: /setup\//,
    },
  ],

  webServer: {
    command: "pnpm dev",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
