import type { createClient } from "@/lib/supabase/client";
import { dataOrThrow } from "@/lib/supabase-result";

type SupabaseClient = ReturnType<typeof createClient>;

export type Plan = "free" | "basic" | "pro" | "enterprise";

// Planos que o usuário assina sozinho, pagando pelo app.
// Enterprise fica de fora de propósito: é negociado e concedido na mão.
export type PayablePlan = "basic" | "pro";

export type PlanFeature = {
  label: string;
  included: boolean;
};

export type PlanConfig = {
  id: Plan;
  name: string;
  vehicleLimit: number;
  refuelLimitPerVehicle: number;
  maintenanceLimitPerVehicle: number;
  priceLabel: string;
  // Valor em centavos — é o que o servidor cobra. priceLabel é só apresentação:
  // o checkout nunca deriva valor de string formatada, e nunca aceita valor
  // vindo do cliente. null = não vendido pelo app (free e enterprise).
  priceCents: number | null;
  period: string;
  description: string;
  features: PlanFeature[];
  popular?: boolean;
};

export const SUPPORT_EMAIL = "dojotes_developer@proton.me";

export const SUPPORT_WHATSAPP_URL =
  "https://wa.me/5531991848090?text=Ol%C3%A1%2C%20gostaria%20de%20saber%20mais%20sobre%20o%20Gasolinha!%20Podemos%20conversar%3F!";

export const ENTERPRISE_WHATSAPP_URL =
  "https://wa.me/5531991848090?text=Ol%C3%A1%2C%20tenho%20interesse%20no%20plano%20Enterprise%20do%20Gasolinha%20para%20a%20minha%20frota.";

export const ENTERPRISE_MAILTO = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
  "Interesse no plano Enterprise — Gasolinha"
)}&body=${encodeURIComponent(
  "Olá! Tenho interesse no plano Enterprise para a minha frota. Gostaria de saber mais sobre valores e condições."
)}`;

export const PLANS: Record<Plan, PlanConfig> = {
  free: {
    id: "free",
    name: "Grátis",
    vehicleLimit: 1,
    refuelLimitPerVehicle: 5,
    maintenanceLimitPerVehicle: 0,
    priceLabel: "R$ 0",
    priceCents: null,
    period: "",
    description: "Para experimentar sem compromisso",
    features: [
      { label: "1 veículo", included: true },
      { label: "5 abastecimentos", included: true },
      { label: "Cálculo de km/L", included: true },
      { label: "Histórico de manutenções", included: false },
      { label: "Relatórios", included: false },
      { label: "Sem cartão de crédito", included: true },
    ],
  },
  basic: {
    id: "basic",
    name: "Básico",
    vehicleLimit: 2,
    refuelLimitPerVehicle: 100,
    maintenanceLimitPerVehicle: 3,
    priceLabel: "R$ 9,90",
    priceCents: 990,
    period: "/mês",
    description: "Para quem quer acompanhar de verdade",
    features: [
      { label: "2 veículos", included: true },
      { label: "100 abastecimentos por veículo", included: true },
      { label: "Cálculo de km/L", included: true },
      { label: "3 manutenções por veículo", included: true },
      { label: "Relatórios básicos", included: true },
      { label: "Suporte prioritário", included: true },
    ],
    popular: true,
  },
  pro: {
    id: "pro",
    name: "Pro",
    vehicleLimit: 4,
    refuelLimitPerVehicle: Infinity,
    maintenanceLimitPerVehicle: Infinity,
    priceLabel: "R$ 19,90",
    priceCents: 1990,
    period: "/mês",
    description: "Para quem tem mais de um veículo",
    features: [
      { label: "Até 4 veículos", included: true },
      { label: "Registros ilimitados", included: true },
      { label: "Cálculo de km/L", included: true },
      { label: "Manutenções ilimitadas", included: true },
      { label: "Relatórios completos + filtros", included: true },
      { label: "Suporte prioritário", included: true },
    ],
  },
  enterprise: {
    id: "enterprise",
    name: "Enterprise",
    vehicleLimit: Infinity,
    refuelLimitPerVehicle: Infinity,
    maintenanceLimitPerVehicle: Infinity,
    priceLabel: "A combinar",
    priceCents: null,
    period: "",
    description: "Para frotas e empresas",
    features: [
      { label: "Veículos ilimitados", included: true },
      { label: "Registros ilimitados", included: true },
      { label: "Manutenções ilimitadas", included: true },
      { label: "Suporte dedicado", included: true },
      { label: "Plano sob medida", included: true },
    ],
  },
};

export const PLAN_ORDER: Plan[] = ["free", "basic", "pro", "enterprise"];

// Plans that appear in the public pricing cards grid.
// Enterprise is shown in its own banner below the cards.
export const PUBLIC_PLANS: Plan[] = ["free", "basic", "pro"];

export function isUnlimited(n: number): boolean {
  return !Number.isFinite(n);
}

export function nextPlan(p: Plan): Plan | null {
  const i = PLAN_ORDER.indexOf(p);
  if (i < 0 || i >= PLAN_ORDER.length - 1) return null;
  return PLAN_ORDER[i + 1];
}

export function isPlan(value: unknown): value is Plan {
  return typeof value === "string" && PLAN_ORDER.includes(value as Plan);
}

export function isPayablePlan(value: unknown): value is PayablePlan {
  return value === "basic" || value === "pro";
}

/**
 * O plano que o usuário realmente pode usar agora.
 *
 * Espelha public.effective_plan() no Postgres (supabase/schema.sql §1). O banco
 * é a fonte da verdade — isto existe para a UI mostrar o mesmo que os triggers
 * vão aplicar, em vez de anunciar um plano que já venceu.
 *
 * Mantenha os dois sincronizados.
 */
export function getEffectivePlan(
  plan: unknown,
  planExpiresAt: string | Date | null | undefined
): Plan {
  if (!isPlan(plan)) return "free";
  if (plan === "free") return "free";
  if (!planExpiresAt) return plan;

  const expiresAt =
    planExpiresAt instanceof Date ? planExpiresAt : new Date(planExpiresAt);
  // Data inválida: não dá para afirmar que expirou, então preserva o acesso.
  // Rebaixar por erro de parse seria pior do que conceder um período a mais.
  if (Number.isNaN(expiresAt.getTime())) return plan;

  return expiresAt.getTime() > Date.now() ? plan : "free";
}

/**
 * Lança LoadError se a consulta falhar. Já retornou "free" no erro, e isso
 * mostrava limites e tela de upgrade do plano grátis para assinantes sempre que
 * a rede oscilava — ver lib/supabase-result.ts.
 */
export async function getUserPlan(
  supabase: SupabaseClient,
  userId: string
): Promise<Plan> {
  const res = await supabase
    .from("profiles")
    .select("plan, plan_expires_at")
    .eq("id", userId)
    .single();
  const data = dataOrThrow(res);
  return getEffectivePlan(data.plan, data.plan_expires_at);
}
