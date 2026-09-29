/**
 * Liga o checkout real.
 *
 * Enquanto desligado, os CTAs de upgrade continuam no fluxo antigo de
 * upgrade_interests ("deixar interesse"). O motivo é de produto, não técnico:
 * os planos pagos anunciam relatórios em lib/plans.ts e na tela de upsell, e
 * relatórios ainda não existem — cobrar antes disso seria vender promessa.
 *
 * Ligar quando relatórios entrarem.
 */
export const BILLING_ENABLED =
  process.env.NEXT_PUBLIC_BILLING_ENABLED === "true";
