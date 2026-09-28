-- Trilho de pagamento: assinaturas pagas via Pix (AbacatePay).
--
-- Até aqui os planos existiam na modelagem (profiles.plan + triggers de limite)
-- mas não havia como um usuário sair do free sozinho: protect_profile_plan()
-- rejeita mudança de plano vinda de JWT authenticated/anon, então plan só mudava
-- na mão pelo console. Esta migration cria o que falta para o webhook (service
-- role) promover e rebaixar contas.
--
-- Três coisas acontecem aqui:
--   1. profiles.plan_expires_at + effective_plan(): "acesso até o fim do período
--      pago" sem cron. O plano volta para free sozinho quando a data vence.
--   2. Correção do bug de edição travada após rebaixamento (ver seção 3).
--   3. Tabelas subscriptions / payments / webhook_events.
--
-- IMPORTANTE: os limites nos triggers continuam espelhando lib/plans.ts.
-- Mantenha os dois sincronizados.

BEGIN;

-- ============================================================
-- 1. Expiração de plano
-- ============================================================
-- NULL = sem expiração. É o caso do free e de um enterprise concedido na mão.
-- Contas pagas guardam aqui o fim do período corrente.

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS plan_expires_at TIMESTAMPTZ;

-- Plano efetivo: o que o usuário realmente pode usar agora.
--
-- Esta é a peça que entrega "cancelou mas usa até o fim do mês": o cancelamento
-- só marca a assinatura, não mexe em plan nem em plan_expires_at. O acesso corre
-- até a data e então esta função passa a devolver 'free' sozinha — sem job,
-- sem cron, sem reconciliação.
--
-- STABLE (não IMMUTABLE) porque depende de now().
CREATE OR REPLACE FUNCTION public.effective_plan(p_user_id UUID)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER SET search_path = ''
AS $$
  SELECT CASE
    WHEN p.plan = 'free' THEN 'free'
    WHEN p.plan_expires_at IS NULL THEN p.plan
    WHEN p.plan_expires_at > now() THEN p.plan
    ELSE 'free'
  END
  FROM public.profiles p
  WHERE p.id = p_user_id;
$$;

-- ============================================================
-- 2. Triggers de limite passam a ler o plano efetivo
-- ============================================================
-- Única mudança nas três funções: a origem de user_plan. Os limites, os
-- contadores e as exceções continuam idênticos.

CREATE OR REPLACE FUNCTION public.check_maintenance_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  user_plan TEXT;
  plan_limit INT;
  current_count INT;
BEGIN
  SELECT public.effective_plan(NEW.user_id) INTO user_plan;

  plan_limit := CASE user_plan
    WHEN 'free'       THEN 0
    WHEN 'basic'      THEN 3
    WHEN 'pro'        THEN -1   -- unlimited
    WHEN 'enterprise' THEN -1   -- unlimited
    ELSE 0                      -- desconhecido = mais restritivo
  END;

  IF plan_limit < 0 THEN
    RETURN NEW;
  END IF;

  SELECT count(*) INTO current_count
  FROM public.maintenances
  WHERE vehicle_id = NEW.vehicle_id;

  IF current_count >= plan_limit THEN
    RAISE EXCEPTION 'maintenance_limit_reached'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.check_refuel_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  user_plan TEXT;
  plan_limit INT;
  current_count INT;
BEGIN
  SELECT public.effective_plan(NEW.user_id) INTO user_plan;

  plan_limit := CASE user_plan
    WHEN 'free'       THEN 5
    WHEN 'basic'      THEN 100
    WHEN 'pro'        THEN -1
    WHEN 'enterprise' THEN -1
    ELSE 5
  END;

  IF plan_limit < 0 THEN
    RETURN NEW;
  END IF;

  SELECT count(*) INTO current_count
  FROM public.refuels
  WHERE vehicle_id = NEW.vehicle_id;

  IF current_count >= plan_limit THEN
    RAISE EXCEPTION 'refuel_limit_reached'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

-- ============================================================
-- 3. check_vehicle_limit: plano efetivo + correção de edição após rebaixamento
-- ============================================================
-- O bug: o trigger roda em BEFORE INSERT OR UPDATE. Um usuário Pro com 4
-- veículos que volta para free (limite 1) ficava impedido de editar QUALQUER
-- veículo — ao editar o veículo A, a contagem dos outros três já estourava o
-- limite de 1 e o trigger levantava vehicle_limit_reached. Era inalcançável
-- enquanto ninguém rebaixava; com billing real vira rotina.
--
-- A correção: editar uma linha que já estava ativa não muda a contagem de
-- ativos, então não há o que validar. O guard original continua de pé porque
-- reativar (is_active false -> true) ainda passa pela checagem, mantendo
-- fechado o bypass "desativa atual -> insere novo -> reativa antigo".

CREATE OR REPLACE FUNCTION public.check_vehicle_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  user_plan TEXT;
  plan_limit INT;
  current_count INT;
BEGIN
  -- Veículo inativo não conta contra o limite.
  IF NOT NEW.is_active THEN
    RETURN NEW;
  END IF;

  -- Já estava ativo e continua ativo: a contagem não muda, nada a validar.
  -- Sem isto, um usuário rebaixado não consegue editar os veículos que já tem.
  IF TG_OP = 'UPDATE' AND OLD.is_active AND NEW.is_active THEN
    RETURN NEW;
  END IF;

  SELECT public.effective_plan(NEW.user_id) INTO user_plan;

  plan_limit := CASE user_plan
    WHEN 'free'       THEN 1
    WHEN 'basic'      THEN 2
    WHEN 'pro'        THEN 4
    WHEN 'enterprise' THEN -1   -- unlimited
    ELSE 1                      -- desconhecido = mais restritivo
  END;

  IF plan_limit < 0 THEN
    RETURN NEW;
  END IF;

  SELECT count(*) INTO current_count
  FROM public.vehicles
  WHERE user_id = NEW.user_id
    AND is_active = true
    AND id <> NEW.id;   -- exclui a própria linha (edições/UPDATE)

  IF current_count >= plan_limit THEN
    RAISE EXCEPTION 'vehicle_limit_reached'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

-- ============================================================
-- 4. Assinaturas
-- ============================================================
-- Uma assinatura por usuário (UNIQUE em user_id) — o upsert do webhook depende
-- disso. Enterprise não entra: é concedido na mão, fora deste fluxo.
--
-- billing_cycle já nasce aqui para que o plano anual não exija migration depois.
-- Hoje só 'monthly' é emitido.

CREATE TABLE IF NOT EXISTS subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
  plan TEXT NOT NULL CHECK (plan IN ('basic', 'pro')),
  status TEXT NOT NULL CHECK (status IN ('pending', 'active', 'past_due', 'canceled')),
  billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly', 'annual')),
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  canceled_at TIMESTAMPTZ,
  abacate_customer_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Ledger de cobranças. abacate_id é UNIQUE porque é a chave de lookup do
-- webhook: gravamos na criação da cobrança e o webhook encontra a linha por ele.
-- É de propósito que a identidade venha daqui e não do metadata do AbacatePay —
-- os webhooks de assinatura nativa deles não devolvem metadata/externalId, então
-- não dependemos disso em nenhum momento.
CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  subscription_id UUID REFERENCES subscriptions(id) ON DELETE SET NULL,
  abacate_id TEXT NOT NULL UNIQUE,
  plan TEXT NOT NULL CHECK (plan IN ('basic', 'pro')),
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  status TEXT NOT NULL CHECK (status IN ('pending', 'paid', 'expired', 'refunded')),
  paid_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payments_user_id ON payments(user_id);
CREATE INDEX IF NOT EXISTS idx_payments_abacate_id ON payments(abacate_id);

-- Idempotência de webhook. Toda retentativa do mesmo evento chega com o mesmo
-- id (log_...), então a PK basta para descartar reentrega.
--
-- Atenção: reenvio manual pelo painel do AbacatePay gera um id NOVO. Essa tabela
-- não cobre esse caso — quem cobre é a transição de status em payments
-- (pending -> paid só acontece uma vez). As duas proteções são necessárias.
CREATE TABLE IF NOT EXISTS webhook_events (
  id TEXT PRIMARY KEY,
  event TEXT NOT NULL,
  payload JSONB NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 5. RLS: leitura própria, escrita só service role
-- ============================================================
-- Mesmo padrão já usado em profiles: a ausência de policy é a proteção. Sem
-- policy de INSERT/UPDATE/DELETE, o cliente não escreve nem que queira, e todo
-- write de billing passa pelo service role no webhook.

ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE webhook_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "subscriptions_select_own" ON subscriptions;
CREATE POLICY "subscriptions_select_own" ON subscriptions
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "payments_select_own" ON payments;
CREATE POLICY "payments_select_own" ON payments
  FOR SELECT USING (auth.uid() = user_id);

-- webhook_events: RLS ligado e nenhuma policy = invisível para o cliente.

-- ============================================================
-- 6. Crédito de pagamento (atômico)
-- ============================================================
-- Rodada dentro de BEGIN/COMMIT porque é dinheiro: marcar o pagamento, estender
-- a assinatura e promover o profile precisam acontecer juntos ou não acontecer.
--
-- Fazer isso em três chamadas separadas do client deixaria um estado parcial
-- possível — pagamento marcado como pago sem a assinatura estendida — e a
-- retentativa do webhook veria "já creditado" e nunca corrigiria. Aqui, se
-- qualquer passo falhar, a transação inteira volta atrás e a retentativa
-- reprocessa do zero.
--
-- Idempotência: o UPDATE condicionado a status='pending' é o ponto de
-- serialização. Duas entregas simultâneas competem por ele e só uma leva.
-- Retorna false quando não havia nada a creditar.
CREATE OR REPLACE FUNCTION public.credit_payment(p_abacate_id TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_payment   public.payments%ROWTYPE;
  v_period_end TIMESTAMPTZ;
  v_sub_id    UUID;
BEGIN
  UPDATE public.payments
     SET status = 'paid', paid_at = now()
   WHERE abacate_id = p_abacate_id
     AND status = 'pending'
  RETURNING * INTO v_payment;

  -- Nenhuma linha: já creditado, ou cobrança que não é nossa.
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  -- Empilha um ciclo a partir do fim do período atual, ou de agora se já venceu.
  -- Pagar dois QRs dá dois meses em vez de perder dinheiro.
  SELECT id, GREATEST(COALESCE(current_period_end, now()), now())
    INTO v_sub_id, v_period_end
    FROM public.subscriptions
   WHERE user_id = v_payment.user_id;

  v_period_end := COALESCE(v_period_end, now()) + INTERVAL '1 month';

  INSERT INTO public.subscriptions (
    user_id, plan, status, billing_cycle,
    current_period_start, current_period_end, canceled_at, updated_at
  )
  VALUES (
    v_payment.user_id, v_payment.plan, 'active', 'monthly',
    now(), v_period_end, NULL, now()
  )
  ON CONFLICT (user_id) DO UPDATE
    SET plan                 = EXCLUDED.plan,
        status               = 'active',
        current_period_start = EXCLUDED.current_period_start,
        current_period_end   = EXCLUDED.current_period_end,
        canceled_at          = NULL,
        updated_at           = now()
  RETURNING id INTO v_sub_id;

  UPDATE public.payments
     SET subscription_id = v_sub_id
   WHERE id = v_payment.id;

  UPDATE public.profiles
     SET plan = v_payment.plan,
         plan_expires_at = v_period_end
   WHERE id = v_payment.user_id;

  RETURN true;
END;
$$;

-- Só o service role executa. Sem isto, qualquer usuário logado chamaria a RPC.
REVOKE ALL ON FUNCTION public.credit_payment(TEXT) FROM PUBLIC, anon, authenticated;

COMMIT;
