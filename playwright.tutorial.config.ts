import { defineConfig, devices } from "@playwright/test";
import path from "node:path";

/**
 * Config só da gravação dos clipes do tutorial (`pnpm tutorial:record`).
 *
 * Separada da config principal de propósito: gravar não é testar, leva minutos
 * e sobrescreveria os vídeos a cada `pnpm test:e2e`. O sufixo `.recording.ts`
 * garante que a config principal (testMatch padrão `*.spec|test`) nunca pegue
 * o arquivo de gravação.
 *
 * Sem projects de setup: o spec de gravação cria e apaga os próprios usuários.
 */
try {
  process.loadEnvFile(path.join(__dirname, ".env.local"));
} catch {
  // Ausente é problema do createAdminClient, que falha com mensagem clara.
}

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./e2e/tutorial",
  testMatch: /\.recording\.ts$/,
  // Um clipe por vez: as pausas do roteiro são em tempo real, e dois
  // navegadores disputando CPU com o `next dev` dariam vídeo engasgado.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: "list",

  expect: { timeout: 15_000 },
  timeout: 180_000,

  use: {
    ...devices["Desktop Chrome"],
    baseURL,
    viewport: { width: 375, height: 812 },
    isMobile: false,
  },

  webServer: {
    command: "pnpm dev",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
