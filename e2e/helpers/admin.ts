import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import fs from "node:fs";
import path from "node:path";

/**
 * Cliente service role para os testes.
 *
 * Não reaproveita lib/supabase/admin.ts de propósito: aquele arquivo tem
 * `import "server-only"` no topo (e o comentário lá explica por quê), o que
 * quebra fora do runtime do Next.
 *
 * O service role é o que destrava os testes: o trigger protect_profile_plan
 * (supabase/schema.sql §1) bloqueia mudança de plano vinda de JWT
 * authenticated/anon, e profiles não tem policy de INSERT/DELETE para o
 * cliente. Semear e limpar só é possível por aqui.
 */
export function createAdminClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL ausente. Os testes E2E leem o .env.local."
    );
  }
  if (!serviceRoleKey) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY ausente no .env.local.\n" +
        "Pegue em Supabase > projeto dev > Settings > API > service_role.\n" +
        "Sem ela não é possível criar nem apagar os usuários de teste."
    );
  }

  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Repete a operação quando a falha é de rede.
 *
 * O projeto Supabase de dev derruba conexão de vez em quando sob a carga desta
 * suíte, e o sintoma é `TypeError: fetch failed` — falha em nível de conexão,
 * não status HTTP, então não há `error` estruturado para inspecionar. Sem isto,
 * um blip derruba um teste ou, pior, deixa usuário de teste para trás.
 */
async function comRetry<T>(rotulo: string, fn: () => PromiseLike<T>): Promise<T> {
  const TENTATIVAS = 4;
  let ultimoErro: unknown;

  for (let i = 0; i < TENTATIVAS; i++) {
    try {
      return await fn();
    } catch (erro) {
      ultimoErro = erro;
      const msg = String((erro as Error)?.message ?? erro);
      const ehRede =
        msg.includes("fetch failed") ||
        msg.includes("ECONNRESET") ||
        msg.includes("ETIMEDOUT") ||
        msg.includes("socket hang up");
      if (!ehRede || i === TENTATIVAS - 1) throw erro;
      await new Promise((r) => setTimeout(r, 300 * 2 ** i));
    }
  }

  throw new Error(`${rotulo}: ${String(ultimoErro)}`);
}

export type Plan = "free" | "basic" | "pro" | "enterprise";

export type TestUser = {
  role: string;
  id: string;
  email: string;
  password: string;
  vehicleId?: string;
};

export const AUTH_DIR = path.join(__dirname, "..", ".auth");
const USERS_FILE = path.join(AUTH_DIR, "users.json");

export const TEST_PASSWORD = "gasolinha-e2e-senha-123";

export function storageStatePath(role: string): string {
  return path.join(AUTH_DIR, `${role}.json`);
}

export function saveUsers(users: Record<string, TestUser>): void {
  fs.mkdirSync(AUTH_DIR, { recursive: true });
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
}

export function loadUsers(): Record<string, TestUser> {
  if (!fs.existsSync(USERS_FILE)) return {};
  return JSON.parse(fs.readFileSync(USERS_FILE, "utf8"));
}

/**
 * Cria um usuário com email já confirmado. O trigger on_auth_user_created
 * (schema.sql:46) insere a linha em profiles na mesma transação, então quando
 * isto retorna o profile já existe.
 */
export async function createTestUser(
  admin: SupabaseClient,
  role: string,
  options: { plan?: Plan; planExpiresAt?: Date | null } = {}
): Promise<TestUser> {
  const email = `gasolinha-e2e-${role}-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}@example.com`;

  const { data, error } = await comRetry(`criar ${role}`, () =>
    admin.auth.admin.createUser({
      email,
      password: TEST_PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: `E2E ${role}` },
    })
  );

  if (error || !data.user) {
    throw new Error(`Falha ao criar usuário de teste "${role}": ${error?.message}`);
  }

  const user: TestUser = { role, id: data.user.id, email, password: TEST_PASSWORD };

  if (options.plan && options.plan !== "free") {
    await setPlan(admin, user.id, options.plan, options.planExpiresAt);
  }

  return user;
}

/** Só o service role consegue: protect_profile_plan barra authenticated/anon. */
export async function setPlan(
  admin: SupabaseClient,
  userId: string,
  plan: Plan,
  planExpiresAt?: Date | null
): Promise<void> {
  const patch: Record<string, unknown> = { plan };
  if (planExpiresAt !== undefined) {
    patch.plan_expires_at = planExpiresAt ? planExpiresAt.toISOString() : null;
  }

  const { error } = await comRetry(`definir plano ${plan}`, () =>
    admin.from("profiles").update(patch).eq("id", userId)
  );
  if (error) {
    throw new Error(`Falha ao definir plano "${plan}" para ${userId}: ${error.message}`);
  }
}

export async function seedVehicle(
  admin: SupabaseClient,
  userId: string,
  overrides: Record<string, unknown> = {}
): Promise<string> {
  const { data, error } = await comRetry("semear veículo", () =>
    admin
      .from("vehicles")
      .insert({
        user_id: userId,
        brand: "Fiat",
        model: "Argo 1.0",
        year: 2022,
        nickname: "Foguete",
        color: "Prata",
        type: "car",
        // Dois combustíveis de propósito: o seletor de combustível do
        // abastecimento só é renderizado quando fuel_types.length > 1.
        fuel_types: ["gasoline", "ethanol"],
        is_active: true,
        ...overrides,
      })
      .select("id")
      .single()
  );

  if (error || !data) {
    throw new Error(`Falha ao semear veículo: ${error?.message}`);
  }
  return data.id as string;
}

export async function seedRefuel(
  admin: SupabaseClient,
  userId: string,
  vehicleId: string,
  overrides: Record<string, unknown> = {}
): Promise<void> {
  const { error } = await comRetry("semear abastecimento", () =>
    admin.from("refuels").insert({
      user_id: userId,
      vehicle_id: vehicleId,
      odometer: 10000,
      liters: 40,
      total_cost: 240,
      fuel_type: "gasoline",
      price_per_liter: 6,
      date: "2026-01-01",
      ...overrides,
    })
  );

  if (error) {
    throw new Error(`Falha ao semear abastecimento: ${error.message}`);
  }
}

export async function seedMaintenance(
  admin: SupabaseClient,
  userId: string,
  vehicleId: string,
  overrides: Record<string, unknown> = {}
): Promise<string> {
  const { data, error } = await comRetry("semear manutenção", () =>
    admin
      .from("maintenances")
      .insert({
        user_id: userId,
        vehicle_id: vehicleId,
        types: ["oil_change"],
        odometer: 10000,
        total_cost: 300,
        date: "2026-01-01",
        ...overrides,
      })
      .select("id")
      .single()
  );

  if (error || !data) {
    throw new Error(`Falha ao semear manutenção: ${error?.message}`);
  }
  return data.id as string;
}

/**
 * Cliente anon logado como o usuário de teste: as requisições saem com o JWT
 * dele (role authenticated), então RLS e os triggers que olham auth.role()
 * valem como no app. É o que permite testar regra de banco sem browser.
 */
export async function signInAs(user: TestUser): Promise<SupabaseClient> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL/NEXT_PUBLIC_SUPABASE_ANON_KEY ausentes. Os testes E2E leem o .env.local."
    );
  }

  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await comRetry(`login ${user.role}`, () =>
    client.auth.signInWithPassword({ email: user.email, password: TEST_PASSWORD })
  );
  if (error) {
    throw new Error(`Falha ao logar como "${user.role}": ${error.message}`);
  }
  return client;
}

/**
 * Semeia N abastecimentos com odômetro crescente, num único insert.
 *
 * Multi-linha é seguro aqui: o trigger enforce_refuel_limit faz SELECT count(*)
 * em BEFORE INSERT FOR EACH ROW e **enxerga** as linhas anteriores do mesmo
 * comando — verificado contra o banco (5 linhas num insert passam no free, 6
 * falham com refuel_limit_reached e nenhuma é gravada). Importa porque um
 * request por linha gerava ~100 chamadas no spec de sincronia, carga suficiente
 * para o projeto de dev começar a derrubar conexão.
 */
export async function seedRefuels(
  admin: SupabaseClient,
  userId: string,
  vehicleId: string,
  count: number
): Promise<void> {
  if (count === 0) return;

  const linhas = Array.from({ length: count }, (_, i) => ({
    user_id: userId,
    vehicle_id: vehicleId,
    odometer: 10000 + i * 400,
    liters: 40,
    total_cost: 240,
    fuel_type: "gasoline",
    price_per_liter: 6,
    date: "2026-01-01",
    km_per_liter: i === 0 ? null : 10,
    km_driven: i === 0 ? null : 400,
  }));

  const { error } = await comRetry("semear abastecimentos", () =>
    admin.from("refuels").insert(linhas)
  );

  if (error) {
    throw new Error(`Falha ao semear ${count} abastecimentos: ${error.message}`);
  }
}

/**
 * Hard delete. A UI faz soft delete (is_active = false), que não libera o
 * limite contado pelo trigger — para o teste ser idempotente sob retry, tem
 * que apagar a linha.
 */
export async function deleteVehicles(
  admin: SupabaseClient,
  userId: string
): Promise<void> {
  const { error } = await comRetry("apagar veículos", () =>
    admin.from("vehicles").delete().eq("user_id", userId)
  );
  if (error) throw new Error(`Falha ao apagar veículos: ${error.message}`);
}

export async function deleteRefuels(
  admin: SupabaseClient,
  userId: string
): Promise<void> {
  const { error } = await comRetry("apagar abastecimentos", () =>
    admin.from("refuels").delete().eq("user_id", userId)
  );
  if (error) throw new Error(`Falha ao apagar abastecimentos: ${error.message}`);
}

/**
 * Apaga os arquivos do usuário no bucket de anexos. O cascade do banco não
 * alcança o Storage, e sem isto cada run deixaria arquivos no projeto de dev.
 * Estrutura: {userId}/{maintenanceId}/{arquivo}.
 */
export async function deleteAttachmentFiles(
  admin: SupabaseClient,
  userId: string
): Promise<void> {
  const bucket = admin.storage.from("maintenance-attachments");
  const { data: pastas, error } = await comRetry("listar anexos", () =>
    bucket.list(userId, { limit: 1000 })
  );
  if (error) throw new Error(`Falha ao listar anexos: ${error.message}`);

  const caminhos: string[] = [];
  for (const pasta of pastas ?? []) {
    const { data: arquivos } = await comRetry("listar anexos", () =>
      bucket.list(`${userId}/${pasta.name}`, { limit: 1000 })
    );
    for (const arquivo of arquivos ?? []) {
      caminhos.push(`${userId}/${pasta.name}/${arquivo.name}`);
    }
  }
  if (caminhos.length === 0) return;

  const { error: erroRemocao } = await comRetry("apagar anexos", () =>
    bucket.remove(caminhos)
  );
  if (erroRemocao) {
    throw new Error(`Falha ao apagar anexos: ${erroRemocao.message}`);
  }
}

/** Fotos de perfil: {userId}/{arquivo}, sem subpasta. */
export async function deleteAvatarFiles(
  admin: SupabaseClient,
  userId: string
): Promise<void> {
  const bucket = admin.storage.from("avatars");
  const { data: arquivos, error } = await comRetry("listar avatares", () =>
    bucket.list(userId, { limit: 1000 })
  );
  if (error) throw new Error(`Falha ao listar avatares: ${error.message}`);

  const caminhos = (arquivos ?? []).map((a) => `${userId}/${a.name}`);
  if (caminhos.length === 0) return;

  const { error: erroRemocao } = await comRetry("apagar avatares", () =>
    bucket.remove(caminhos)
  );
  if (erroRemocao) {
    throw new Error(`Falha ao apagar avatares: ${erroRemocao.message}`);
  }
}

/**
 * Apaga o usuário e, em cascata, tudo dele: profiles.id referencia
 * auth.users ON DELETE CASCADE, e vehicles/refuels/upgrade_interests/
 * maintenances/maintenance_attachments cascateiam de profiles(id). Os
 * arquivos do Storage saem antes, à parte.
 */
export async function deleteTestUser(
  admin: SupabaseClient,
  userId: string
): Promise<void> {
  await deleteAttachmentFiles(admin, userId);
  await deleteAvatarFiles(admin, userId);
  const { error } = await comRetry("apagar usuário", () =>
    admin.auth.admin.deleteUser(userId)
  );
  if (error) {
    throw new Error(`Falha ao apagar usuário ${userId}: ${error.message}`);
  }
}

/**
 * Rede de segurança: apaga usuários de teste órfãos de execuções anteriores.
 *
 * Um run que morre no meio (Ctrl+C, crash, queda de rede no teardown) deixa
 * usuários para trás, e eles se acumulam silenciosamente no projeto de dev.
 * O corte por idade evita que uma execução apague os usuários de outra que
 * esteja rodando em paralelo: a suíte inteira leva ~2 minutos.
 */
export async function sweepOrphanTestUsers(
  admin: SupabaseClient,
  idadeMinimaMs = 30 * 60 * 1000
): Promise<string[]> {
  const { data, error } = await comRetry("listar usuários", () =>
    admin.auth.admin.listUsers({ perPage: 1000 })
  );
  if (error) throw new Error(`Falha ao listar usuários: ${error.message}`);

  const limite = Date.now() - idadeMinimaMs;
  const orfaos = data.users.filter(
    (u) =>
      (u.email ?? "").startsWith("gasolinha-e2e-") &&
      new Date(u.created_at).getTime() < limite
  );

  const apagados: string[] = [];
  for (const u of orfaos) {
    try {
      await deleteTestUser(admin, u.id);
      apagados.push(u.email!);
    } catch {
      // Órfão que resiste não deve derrubar o teardown do run atual.
    }
  }
  return apagados;
}
