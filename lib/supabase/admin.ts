import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Cliente Supabase com service role — ignora RLS.
 *
 * Existe por uma razão só: o trigger protect_profile_plan (supabase/schema.sql §1)
 * rejeita mudança de profiles.plan vinda de JWT authenticated/anon, de propósito.
 * Então promover ou rebaixar uma conta só é possível por aqui, a partir do
 * webhook de pagamento.
 *
 * Nunca importe isto de um client component. O `import "server-only"` acima
 * quebra o build se alguém tentar — vale a dependência, porque todo o diretório
 * app/(app)/ é client component e o erro seria fácil de cometer.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      "createAdminClient: NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY são obrigatórias."
    );
  }

  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
