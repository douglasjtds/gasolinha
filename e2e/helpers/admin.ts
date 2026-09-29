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

  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: TEST_PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: `E2E ${role}` },
  });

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

  const { error } = await admin.from("profiles").update(patch).eq("id", userId);
  if (error) {
    throw new Error(`Falha ao definir plano "${plan}" para ${userId}: ${error.message}`);
  }
}

export async function seedVehicle(
  admin: SupabaseClient,
  userId: string,
  overrides: Record<string, unknown> = {}
): Promise<string> {
  const { data, error } = await admin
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
    .single();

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
  const { error } = await admin.from("refuels").insert({
    user_id: userId,
    vehicle_id: vehicleId,
    odometer: 10000,
    liters: 40,
    total_cost: 240,
    fuel_type: "gasoline",
    price_per_liter: 6,
    date: "2026-01-01",
    ...overrides,
  });

  if (error) {
    throw new Error(`Falha ao semear abastecimento: ${error.message}`);
  }
}

/** Semeia N abastecimentos com odômetro crescente, um request por linha. */
export async function seedRefuels(
  admin: SupabaseClient,
  userId: string,
  vehicleId: string,
  count: number
): Promise<void> {
  for (let i = 0; i < count; i++) {
    await seedRefuel(admin, userId, vehicleId, {
      odometer: 10000 + i * 400,
      km_per_liter: i === 0 ? null : 10,
      km_driven: i === 0 ? null : 400,
    });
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
  const { error } = await admin.from("vehicles").delete().eq("user_id", userId);
  if (error) throw new Error(`Falha ao apagar veículos: ${error.message}`);
}

export async function deleteRefuels(
  admin: SupabaseClient,
  userId: string
): Promise<void> {
  const { error } = await admin.from("refuels").delete().eq("user_id", userId);
  if (error) throw new Error(`Falha ao apagar abastecimentos: ${error.message}`);
}

/**
 * Apaga o usuário e, em cascata, tudo dele: profiles.id referencia
 * auth.users ON DELETE CASCADE, e vehicles/refuels/upgrade_interests/
 * maintenances cascateiam de profiles(id).
 */
export async function deleteTestUser(
  admin: SupabaseClient,
  userId: string
): Promise<void> {
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) {
    throw new Error(`Falha ao apagar usuário ${userId}: ${error.message}`);
  }
}
