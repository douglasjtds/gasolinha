-- Gasolinha Database Schema
-- Run this in the Supabase SQL Editor to create all tables

-- ============================================================
-- 1. Profiles (linked to auth.users)
-- ============================================================
CREATE TABLE profiles (
  id UUID PRIMARY KEY REFERENCES auth.users ON DELETE CASCADE,
  name TEXT,
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'basic', 'pro', 'enterprise')),
  -- NULL = sem expiração (free, ou enterprise concedido na mão).
  -- Contas pagas guardam aqui o fim do período corrente. Ver effective_plan().
  plan_expires_at TIMESTAMPTZ,
  -- Caminho da foto no bucket público `avatars` (§10). NULL = sem foto enviada;
  -- a tela cai para a foto do Google, se houver.
  avatar_path TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

-- Cliente só lê e atualiza a própria linha. A criação do profile é feita pelo
-- trigger handle_new_user (SECURITY DEFINER, ignora RLS) e a exclusão só vem do
-- cascade de auth.users — por isso não há policy de INSERT/DELETE para o cliente.
-- Isso, somado ao trigger protect_profile_plan abaixo, impede o vetor de
-- escalonamento DELETE+INSERT da coluna plan.
CREATE POLICY "profiles_select_own"
  ON profiles FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY "profiles_update_own"
  ON profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id, name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.email));
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Protege a coluna plan contra escrita pelo cliente (billing guard).
-- Sem granularidade de coluna na RLS, sem este trigger qualquer usuário logado se
-- autopromove a 'enterprise' via DevTools, neutralizando os triggers de limite de
-- refuels/maintenances (seção 7). Cobre INSERT e UPDATE: no INSERT o baseline
-- permitido para o cliente é 'free', fechando o vetor DELETE+INSERT (sem ele, um
-- usuário deletava a própria linha e reinseria com plan='enterprise'). Mudanças de
-- plano só podem vir do service role ou de conexão admin direta; nunca do contexto
-- cliente (authenticated/anon).
CREATE OR REPLACE FUNCTION public.protect_profile_plan()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  jwt_role TEXT;
  prev_plan TEXT;
BEGIN
  -- Em INSERT não há OLD; o baseline permitido para o cliente é 'free'.
  prev_plan := CASE WHEN TG_OP = 'UPDATE' THEN OLD.plan ELSE 'free' END;

  IF NEW.plan IS DISTINCT FROM prev_plan THEN
    jwt_role := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role';
    IF jwt_role IN ('authenticated', 'anon') THEN
      RAISE EXCEPTION 'plan_change_not_allowed_from_client'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_profile_plan ON profiles;
CREATE TRIGGER protect_profile_plan
  BEFORE INSERT OR UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_plan();

-- Plano efetivo: o que o usuário realmente pode usar agora.
--
-- Esta é a peça que entrega "cancelou mas usa até o fim do mês": o cancelamento
-- só marca a assinatura, não mexe em plan nem em plan_expires_at. O acesso corre
-- até a data e então esta função passa a devolver 'free' sozinha — sem job,
-- sem cron, sem reconciliação.
--
-- Os triggers de limite (§7) consultam ela, nunca profiles.plan direto.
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
-- 2. Vehicles
-- ============================================================
CREATE TABLE vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  model TEXT NOT NULL,
  brand TEXT,
  year INTEGER,
  nickname TEXT,
  color TEXT,
  type TEXT NOT NULL CHECK (type IN ('car', 'motorcycle', 'truck')),
  fuel_types TEXT[] NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  -- Transferência de propriedade (§11). sold_at: vendido, só leitura na conta
  -- do vendedor. transferred_from_vehicle_id: veículo de origem, na conta do
  -- comprador — sem FK, o vendedor pode apagar a conta sem levar este junto.
  -- Só o service role escreve as duas (protect_vehicle_transfer_fields).
  sold_at TIMESTAMPTZ,
  transferred_from_vehicle_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_vehicles_user_id ON vehicles(user_id);

ALTER TABLE vehicles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own vehicles"
  ON vehicles FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ============================================================
-- 3. Refuels
-- ============================================================
CREATE TABLE refuels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  odometer NUMERIC NOT NULL,
  liters NUMERIC(10,2) NOT NULL,
  total_cost NUMERIC(10,2) NOT NULL,
  fuel_type TEXT NOT NULL,
  km_per_liter NUMERIC(10,2),
  price_per_liter NUMERIC(10,2),
  km_driven NUMERIC(10,2),
  notes TEXT,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- inherited_from_transfer_id (registro herdado do dono anterior) é adicionada
-- em §11, depois de vehicle_transfers existir.

CREATE INDEX idx_refuels_vehicle_date ON refuels(vehicle_id, date DESC);
CREATE INDEX idx_refuels_user_id ON refuels(user_id);

ALTER TABLE refuels ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own refuels"
  ON refuels FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ============================================================
-- 4. Upgrade Interests
-- ============================================================
CREATE TABLE upgrade_interests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  plan_interest TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE upgrade_interests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own upgrade interests"
  ON upgrade_interests FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ============================================================
-- 5. Maintenances
-- ============================================================
CREATE TABLE maintenances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  types TEXT[] NOT NULL CHECK (
    array_length(types, 1) >= 1
    AND types <@ ARRAY['oil_change', 'tire_change', 'general_inspection']::TEXT[]
  ),
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  odometer NUMERIC NOT NULL,
  total_cost NUMERIC(10,2) NOT NULL,
  shop TEXT,
  notes TEXT,
  reminders JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- inherited_from_transfer_id (registro herdado do dono anterior) é adicionada
-- em §11, depois de vehicle_transfers existir.

CREATE INDEX idx_maintenances_vehicle_date ON maintenances(vehicle_id, date DESC);
CREATE INDEX idx_maintenances_user_id ON maintenances(user_id);

ALTER TABLE maintenances ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own maintenances"
  ON maintenances FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ============================================================
-- 6. Vehicle Ownership Enforcement (cross-table integrity)
-- ============================================================
-- Garante que refuels.vehicle_id e maintenances.vehicle_id sempre
-- pertencem ao mesmo user_id da linha — RLS sozinho não cobre isso.

CREATE OR REPLACE FUNCTION public.check_vehicle_belongs_to_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.vehicles
    WHERE id = NEW.vehicle_id
      AND user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION
      'vehicle % does not belong to user % (cross-table ownership check failed)',
      NEW.vehicle_id, NEW.user_id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER enforce_vehicle_ownership_on_refuels
  BEFORE INSERT OR UPDATE ON refuels
  FOR EACH ROW EXECUTE FUNCTION public.check_vehicle_belongs_to_user();

CREATE TRIGGER enforce_vehicle_ownership_on_maintenances
  BEFORE INSERT OR UPDATE ON maintenances
  FOR EACH ROW EXECUTE FUNCTION public.check_vehicle_belongs_to_user();

-- ============================================================
-- 7. Plan Limit Enforcement (server-side billing guard)
-- ============================================================
-- Reforça os limites de plano server-side. Cliente continua validando para UX,
-- mas o banco é a fonte da verdade — impede bypass via DevTools/state edit.
--
-- IMPORTANTE: estes limites espelham lib/plans.ts. Mantenha os dois sincronizados.
-- veículos: free=1, basic=2, pro=4, enterprise=ilimitado.
-- refuel/manut. por veículo: free=5/0, basic=100/3, pro=ilimitado, enterprise=ilimitado.
--
-- Registros herdados numa transferência (inherited_from_transfer_id, §11) não
-- contam: a inserção herdada sai cedo e a contagem só olha os próprios. Assim o
-- comprador Grátis (0 manutenções) herda o histórico sem estourar o limite.
-- Só o aceite (service role) cria herdado; o cliente que forjar a coluna é
-- barrado por protect_transferred_records, que dispara depois destes
-- (triggers BEFORE rodam em ordem alfabética: enforce_* < protect_*).
--
-- Usamos duas functions separadas (em vez de uma com TG_TABLE_NAME) porque
-- cada limite vem de um campo distinto do plano e SQL dinâmico para count()
-- prejudica a legibilidade. A duplicação aqui é mínima e intencional.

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
  IF NEW.inherited_from_transfer_id IS NOT NULL THEN
    RETURN NEW;
  END IF;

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
  WHERE vehicle_id = NEW.vehicle_id
    AND inherited_from_transfer_id IS NULL;

  IF current_count >= plan_limit THEN
    RAISE EXCEPTION 'maintenance_limit_reached'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER enforce_maintenance_limit
  BEFORE INSERT ON maintenances
  FOR EACH ROW EXECUTE FUNCTION public.check_maintenance_limit();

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
  IF NEW.inherited_from_transfer_id IS NOT NULL THEN
    RETURN NEW;
  END IF;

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
  WHERE vehicle_id = NEW.vehicle_id
    AND inherited_from_transfer_id IS NULL;

  IF current_count >= plan_limit THEN
    RAISE EXCEPTION 'refuel_limit_reached'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER enforce_refuel_limit
  BEFORE INSERT ON refuels
  FOR EACH ROW EXECUTE FUNCTION public.check_refuel_limit();

-- Limite de veículos por plano.
-- Diferente de refuels/maintenances, vehicles tem is_active e o cliente conta só
-- ativos. Por isso guardamos INSERT E UPDATE (fecha o bypass "desativa atual ->
-- insere novo -> reativa antigo") e excluímos a própria linha da contagem para
-- não barrar edições de um veículo já existente.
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
  -- Sem isto, um usuário rebaixado (ex.: Pro com 4 veículos que volta ao free)
  -- não consegue editar NENHUM veículo, porque a contagem dos outros já estoura
  -- o limite novo. Reativar (false -> true) continua passando pela checagem,
  -- então o bypass "desativa atual -> insere novo -> reativa antigo" segue fechado.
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

CREATE TRIGGER enforce_vehicle_limit
  BEFORE INSERT OR UPDATE ON vehicles
  FOR EACH ROW EXECUTE FUNCTION public.check_vehicle_limit();

-- ============================================================
-- 8. Billing (assinaturas pagas via Pix / AbacatePay)
-- ============================================================
-- Todo write aqui passa pelo service role, no webhook. O cliente só lê.
-- Isso é consequência de protect_profile_plan (§1): mudança de plano vinda de
-- JWT authenticated/anon é rejeitada de propósito.

-- Uma assinatura por usuário (UNIQUE em user_id) — o upsert do webhook depende
-- disso. Enterprise não entra: é concedido na mão, fora deste fluxo.
--
-- billing_cycle já nasce aqui para que o plano anual não exija migration depois.
-- Hoje só 'monthly' é emitido.
CREATE TABLE subscriptions (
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
CREATE TABLE payments (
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

CREATE INDEX idx_payments_user_id ON payments(user_id);
CREATE INDEX idx_payments_abacate_id ON payments(abacate_id);

-- Idempotência de webhook. Toda retentativa do mesmo evento chega com o mesmo
-- id (log_...), então a PK basta para descartar reentrega.
--
-- Atenção: reenvio manual pelo painel do AbacatePay gera um id NOVO. Essa tabela
-- não cobre esse caso — quem cobre é a transição de status em payments
-- (pending -> paid só acontece uma vez). As duas proteções são necessárias.
CREATE TABLE webhook_events (
  id TEXT PRIMARY KEY,
  event TEXT NOT NULL,
  payload JSONB NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE webhook_events ENABLE ROW LEVEL SECURITY;

-- Mesmo padrão de profiles: a ausência de policy é a proteção. Sem policy de
-- INSERT/UPDATE/DELETE, o cliente não escreve nem que queira.
CREATE POLICY "subscriptions_select_own"
  ON subscriptions FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "payments_select_own"
  ON payments FOR SELECT
  USING (auth.uid() = user_id);

-- webhook_events: RLS ligado e nenhuma policy = invisível para o cliente.

-- Crédito de pagamento, atômico.
--
-- Rodada como uma transação porque é dinheiro: marcar o pagamento, estender a
-- assinatura e promover o profile precisam acontecer juntos ou não acontecer.
-- Em chamadas separadas do client, uma falha no meio deixaria estado parcial e
-- a retentativa do webhook veria "já creditado" sem nunca corrigir.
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

-- ============================================================
-- 9. Maintenance Attachments (nota de serviço, Supabase Storage)
-- ============================================================
-- Até 3 arquivos por manutenção. O limite espelha
-- MAX_ATTACHMENTS_PER_MAINTENANCE em lib/maintenance-attachments.ts.
-- Caminho no bucket: {user_id}/{maintenance_id}/{uuid}.{ext}.

CREATE TABLE IF NOT EXISTS public.maintenance_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  maintenance_id UUID NOT NULL REFERENCES public.maintenances(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  storage_path TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL CHECK (
    mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')
  ),
  size_bytes INT NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 10485760),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_maintenance_attachments_maintenance_id
  ON public.maintenance_attachments(maintenance_id);

ALTER TABLE public.maintenance_attachments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own maintenance attachments"
  ON public.maintenance_attachments;
CREATE POLICY "Users manage own maintenance attachments"
  ON public.maintenance_attachments FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Posse cruzada: a manutenção precisa ser do mesmo user_id, e o arquivo
-- precisa estar na pasta dessa manutenção. RLS sozinho não cobre isso.
CREATE OR REPLACE FUNCTION public.check_maintenance_belongs_to_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.maintenances
    WHERE id = NEW.maintenance_id
      AND user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION
      'maintenance % does not belong to user % (cross-table ownership check failed)',
      NEW.maintenance_id, NEW.user_id;
  END IF;

  IF NEW.storage_path NOT LIKE
     NEW.user_id::text || '/' || NEW.maintenance_id::text || '/%' THEN
    RAISE EXCEPTION 'attachment storage_path outside maintenance folder';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_maintenance_ownership_on_attachments
  ON public.maintenance_attachments;
CREATE TRIGGER enforce_maintenance_ownership_on_attachments
  BEFORE INSERT OR UPDATE ON public.maintenance_attachments
  FOR EACH ROW EXECUTE FUNCTION public.check_maintenance_belongs_to_user();

CREATE OR REPLACE FUNCTION public.check_attachment_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  current_count INT;
BEGIN
  -- Trava a manutenção: dois uploads em paralelo não passam ambos do count.
  PERFORM 1 FROM public.maintenances WHERE id = NEW.maintenance_id FOR UPDATE;

  SELECT count(*) INTO current_count
  FROM public.maintenance_attachments
  WHERE maintenance_id = NEW.maintenance_id;

  IF current_count >= 3 THEN
    RAISE EXCEPTION 'attachment_limit_reached'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_attachment_limit ON public.maintenance_attachments;
CREATE TRIGGER enforce_attachment_limit
  BEFORE INSERT ON public.maintenance_attachments
  FOR EACH ROW EXECUTE FUNCTION public.check_attachment_limit();

-- Bucket privado. Os limites aqui são a segunda barreira; o cliente já valida.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'maintenance-attachments',
  'maintenance-attachments',
  false,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO NOTHING;

-- Cada usuário só enxerga a própria pasta ({user_id}/...).
DROP POLICY IF EXISTS "Users read own maintenance files" ON storage.objects;
CREATE POLICY "Users read own maintenance files"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'maintenance-attachments'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users upload own maintenance files" ON storage.objects;
CREATE POLICY "Users upload own maintenance files"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'maintenance-attachments'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users delete own maintenance files" ON storage.objects;
CREATE POLICY "Users delete own maintenance files"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'maintenance-attachments'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- ============================================================
-- 10. Profile Avatars (foto de perfil, Supabase Storage)
-- ============================================================
-- Arquivos em {user_id}/{uuid}.jpg, apontados por profiles.avatar_path.
-- Bucket público: a foto aparece no header de toda tela e URL assinada expira.
-- Limites espelham MAX_AVATAR_BYTES e AVATAR_MIME_TYPES em lib/avatar.ts.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  true,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- A leitura pela URL pública dispensa policy, mas o remove() da API exige
-- SELECT além de DELETE — sem esta, trocar a foto deixaria a antiga para trás.
DROP POLICY IF EXISTS "Users read own avatar files" ON storage.objects;
CREATE POLICY "Users read own avatar files"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users upload own avatar files" ON storage.objects;
CREATE POLICY "Users upload own avatar files"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users delete own avatar files" ON storage.objects;
CREATE POLICY "Users delete own avatar files"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- ============================================================
-- 11. Vehicle Transfers (transferência de propriedade)
-- ============================================================
-- O aceite cria um veículo novo na conta do comprador e COPIA os abastecimentos
-- e manutenções escolhidos pelo vendedor, marcados com
-- inherited_from_transfer_id. O veículo do vendedor vira "vendido"
-- (is_active = false, sold_at) e fica só leitura. Herdados não contam no
-- limite de plano (§7).
-- vehicle_id e from_user_id são anuláveis com ON DELETE SET NULL (e não
-- CASCADE) de propósito: se o vendedor apagar a conta, a linha da
-- transferência sobrevive e com ela o inherited_from_transfer_id das cópias do
-- comprador. Com CASCADE, o SET NULL em refuels/maintenances faria o histórico
-- herdado virar "próprio" (editável e contando no limite do plano).
CREATE TABLE IF NOT EXISTS public.vehicle_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID REFERENCES public.vehicles(id) ON DELETE SET NULL,
  from_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  to_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  code TEXT NOT NULL UNIQUE,
  include_refuels BOOLEAN NOT NULL,
  include_maintenances BOOLEAN NOT NULL,
  include_costs BOOLEAN NOT NULL,
  include_notes BOOLEAN NOT NULL,
  include_attachments BOOLEAN NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'cancelled', 'expired')),
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  -- Sem FK: o veículo novo é do comprador e vive independente desta linha.
  new_vehicle_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- No máximo uma transferência pendente por veículo. Uma pendente já vencida
-- continua ocupando a vaga até alguém marcá-la como 'expired' (a rota de
-- criação faz isso antes de inserir).
CREATE UNIQUE INDEX IF NOT EXISTS idx_vehicle_transfers_one_pending
  ON public.vehicle_transfers(vehicle_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_vehicle_transfers_from_user_id
  ON public.vehicle_transfers(from_user_id);

ALTER TABLE public.vehicle_transfers ENABLE ROW LEVEL SECURITY;

-- Só o vendedor lê as próprias. Sem policy de escrita: tudo passa pelo service
-- role nas rotas do servidor. O comprador nunca lê esta tabela direto.
DROP POLICY IF EXISTS "vehicle_transfers_select_own" ON public.vehicle_transfers;
CREATE POLICY "vehicle_transfers_select_own"
  ON public.vehicle_transfers FOR SELECT
  USING (auth.uid() = from_user_id);

-- ============================================================
-- Colunas novas
-- ============================================================
-- vehicles.sold_at e vehicles.transferred_from_vehicle_id ficam em §2.
ALTER TABLE public.refuels ADD COLUMN IF NOT EXISTS inherited_from_transfer_id UUID
  REFERENCES public.vehicle_transfers(id) ON DELETE SET NULL;
ALTER TABLE public.maintenances ADD COLUMN IF NOT EXISTS inherited_from_transfer_id UUID
  REFERENCES public.vehicle_transfers(id) ON DELETE SET NULL;

-- Para o ON DELETE SET NULL não varrer as tabelas inteiras.
CREATE INDEX IF NOT EXISTS idx_refuels_inherited_from_transfer_id
  ON public.refuels(inherited_from_transfer_id)
  WHERE inherited_from_transfer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_maintenances_inherited_from_transfer_id
  ON public.maintenances(inherited_from_transfer_id)
  WHERE inherited_from_transfer_id IS NOT NULL;

-- ============================================================
-- Proteção de herdados e de veículo vendido (refuels / maintenances)
-- ============================================================
-- Vale só para JWT de cliente (authenticated/anon). Service role (o aceite, as
-- rotas) e o cascade do auth.admin.deleteUser (conexão do GoTrue, sem JWT)
-- passam livres: sem isso, apagar a conta do vendedor ou do comprador falharia
-- aqui.
--
-- DELETE cuja linha de veículo já não existe também passa: é o cascade do
-- comprador apagando o veículo recebido (o veículo some antes das filhas). O
-- veículo vendido do vendedor continua protegido, porque
-- protect_vehicle_transfer_fields barra apagar o próprio veículo.
CREATE OR REPLACE FUNCTION public.protect_transferred_records()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  jwt_role TEXT;
BEGIN
  -- Mesmo critério de protect_profile_plan (§1): a regra vale para JWT de
  -- cliente (authenticated/anon); qualquer outro contexto passa.
  jwt_role := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role';
  IF jwt_role IS NULL OR jwt_role NOT IN ('authenticated', 'anon') THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.inherited_from_transfer_id IS NOT NULL THEN
      RAISE EXCEPTION 'transfer_field_forbidden' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.vehicles
      WHERE id = NEW.vehicle_id AND sold_at IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'vehicle_sold_read_only' USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' AND NOT EXISTS (
    SELECT 1 FROM public.vehicles WHERE id = OLD.vehicle_id
  ) THEN
    RETURN OLD;
  END IF;

  -- UPDATE / DELETE. No UPDATE, o veículo de destino também conta (mover a
  -- linha para um veículo vendido).
  IF EXISTS (
    SELECT 1 FROM public.vehicles
    WHERE sold_at IS NOT NULL
      AND (id = OLD.vehicle_id OR (TG_OP = 'UPDATE' AND id = NEW.vehicle_id))
  ) THEN
    RAISE EXCEPTION 'vehicle_sold_read_only' USING ERRCODE = 'P0001';
  END IF;

  IF TG_OP = 'UPDATE'
     AND NEW.inherited_from_transfer_id IS DISTINCT FROM OLD.inherited_from_transfer_id THEN
    RAISE EXCEPTION 'transfer_field_forbidden' USING ERRCODE = 'P0001';
  END IF;

  IF OLD.inherited_from_transfer_id IS NOT NULL THEN
    -- Exceção: o lembrete de manutenção herdada pode ser editado ou marcado
    -- como feito, senão os alertas que vêm do dono anterior nunca se resolvem.
    IF TG_OP = 'UPDATE'
       AND TG_TABLE_NAME = 'maintenances'
       AND (to_jsonb(NEW) - 'reminders') = (to_jsonb(OLD) - 'reminders') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'inherited_read_only' USING ERRCODE = 'P0001';
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_transferred_records ON public.refuels;
CREATE TRIGGER protect_transferred_records
  BEFORE INSERT OR UPDATE OR DELETE ON public.refuels
  FOR EACH ROW EXECUTE FUNCTION public.protect_transferred_records();

DROP TRIGGER IF EXISTS protect_transferred_records ON public.maintenances;
CREATE TRIGGER protect_transferred_records
  BEFORE INSERT OR UPDATE OR DELETE ON public.maintenances
  FOR EACH ROW EXECUTE FUNCTION public.protect_transferred_records();

-- ============================================================
-- Proteção dos anexos de manutenção herdada ou de veículo vendido
-- ============================================================
-- Mesmo critério de papel: a rota de aceite insere os anexos copiados com o
-- service role e passa. O cascade de uma manutenção apagada também passa (a
-- manutenção já sumiu quando o anexo é apagado, então o EXISTS não acha nada).
CREATE OR REPLACE FUNCTION public.protect_transferred_attachments()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  jwt_role TEXT;
BEGIN
  -- Mesmo critério de protect_profile_plan (§1): a regra vale para JWT de
  -- cliente (authenticated/anon); qualquer outro contexto passa.
  jwt_role := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role';
  IF jwt_role IS NULL OR jwt_role NOT IN ('authenticated', 'anon') THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.maintenances m
    JOIN public.vehicles v ON v.id = m.vehicle_id
    WHERE v.sold_at IS NOT NULL
      AND (
        (TG_OP <> 'INSERT' AND m.id = OLD.maintenance_id)
        OR (TG_OP <> 'DELETE' AND m.id = NEW.maintenance_id)
      )
  ) THEN
    RAISE EXCEPTION 'vehicle_sold_read_only' USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.maintenances m
    WHERE m.inherited_from_transfer_id IS NOT NULL
      AND (
        (TG_OP <> 'INSERT' AND m.id = OLD.maintenance_id)
        OR (TG_OP <> 'DELETE' AND m.id = NEW.maintenance_id)
      )
  ) THEN
    RAISE EXCEPTION 'inherited_read_only' USING ERRCODE = 'P0001';
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_transferred_attachments ON public.maintenance_attachments;
CREATE TRIGGER protect_transferred_attachments
  BEFORE INSERT OR UPDATE OR DELETE ON public.maintenance_attachments
  FOR EACH ROW EXECUTE FUNCTION public.protect_transferred_attachments();

-- ============================================================
-- Proteção dos campos de transferência em vehicles
-- ============================================================
-- Mesmo critério de papel do trigger acima. Ordem em vehicles:
-- enforce_vehicle_limit dispara antes deste (alfabética), então reativar um
-- vendido com a cota cheia devolve vehicle_limit_reached em vez de
-- vehicle_sold_read_only — os dois recusam.
CREATE OR REPLACE FUNCTION public.protect_vehicle_transfer_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  jwt_role TEXT;
BEGIN
  -- Mesmo critério de protect_profile_plan (§1): a regra vale para JWT de
  -- cliente (authenticated/anon); qualquer outro contexto passa.
  jwt_role := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role';
  IF jwt_role IS NULL OR jwt_role NOT IN ('authenticated', 'anon') THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.sold_at IS NOT NULL OR NEW.transferred_from_vehicle_id IS NOT NULL THEN
      RAISE EXCEPTION 'transfer_field_forbidden' USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.sold_at IS NOT NULL THEN
    RAISE EXCEPTION 'vehicle_sold_read_only' USING ERRCODE = 'P0001';
  END IF;

  IF TG_OP = 'UPDATE' AND (
       NEW.sold_at IS DISTINCT FROM OLD.sold_at
       OR NEW.transferred_from_vehicle_id IS DISTINCT FROM OLD.transferred_from_vehicle_id
     ) THEN
    RAISE EXCEPTION 'transfer_field_forbidden' USING ERRCODE = 'P0001';
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_vehicle_transfer_fields ON public.vehicles;
CREATE TRIGGER protect_vehicle_transfer_fields
  BEFORE INSERT OR UPDATE OR DELETE ON public.vehicles
  FOR EACH ROW EXECUTE FUNCTION public.protect_vehicle_transfer_fields();

-- ============================================================
-- accept_vehicle_transfer: o aceite, numa transação
-- ============================================================
-- Chamada pela rota do servidor (service role) com o comprador já autenticado
-- lá. Qualquer RAISE aqui desfaz tudo: inclusive o vehicle_limit_reached do
-- INSERT do veículo, que deixa a transferência 'pending' para o comprador
-- tentar de novo depois de liberar uma vaga.
--
-- Transferência órfã (vendedor apagou a conta ou o veículo: vehicle_id ou
-- from_user_id NULL) cai em transfer_vehicle_unavailable, porque o SELECT do
-- veículo de origem não acha nada.
--
-- Concorrência: o SELECT ... FOR UPDATE serializa aceites do mesmo código. O
-- segundo espera o primeiro terminar, relê a linha já 'accepted' e recebe
-- transfer_not_pending.
--
-- Código vencido: lança transfer_expired SEM gravar status='expired' — o RAISE
-- desfaria o UPDATE de qualquer jeito. O status vencido é derivado
-- (effectiveTransferStatus em lib/vehicle-transfer.ts); quem precisar da linha
-- marcada (ex.: criar uma nova transferência do mesmo veículo) marca antes.
--
-- Os arquivos dos anexos não são copiados aqui (Storage não é transacional):
-- a função devolve a lista e a rota copia os arquivos e insere as linhas de
-- maintenance_attachments.
CREATE OR REPLACE FUNCTION public.accept_vehicle_transfer(p_code TEXT, p_buyer_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_transfer public.vehicle_transfers%ROWTYPE;
  v_source public.vehicles%ROWTYPE;
  v_new_vehicle_id UUID;
  v_attachments JSONB;
BEGIN
  SELECT * INTO v_transfer
  FROM public.vehicle_transfers
  WHERE code = p_code
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'transfer_not_found' USING ERRCODE = 'P0001';
  END IF;
  IF v_transfer.status <> 'pending' THEN
    RAISE EXCEPTION 'transfer_not_pending' USING ERRCODE = 'P0001';
  END IF;
  IF v_transfer.expires_at <= now() THEN
    RAISE EXCEPTION 'transfer_expired' USING ERRCODE = 'P0001';
  END IF;
  IF v_transfer.from_user_id = p_buyer_id THEN
    RAISE EXCEPTION 'transfer_self' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_source
  FROM public.vehicles
  WHERE id = v_transfer.vehicle_id
    AND user_id = v_transfer.from_user_id
  FOR UPDATE;

  IF NOT FOUND OR NOT v_source.is_active OR v_source.sold_at IS NOT NULL THEN
    RAISE EXCEPTION 'transfer_vehicle_unavailable' USING ERRCODE = 'P0001';
  END IF;

  -- check_vehicle_limit pode lançar vehicle_limit_reached aqui; propaga.
  INSERT INTO public.vehicles (
    user_id, model, brand, year, nickname, color, type, fuel_types,
    is_active, transferred_from_vehicle_id
  )
  VALUES (
    p_buyer_id, v_source.model, v_source.brand, v_source.year, v_source.nickname,
    v_source.color, v_source.type, v_source.fuel_types,
    true, v_source.id
  )
  RETURNING id INTO v_new_vehicle_id;

  -- created_at preservado para a ordem de empate (mesma data) continuar a mesma.
  IF v_transfer.include_refuels THEN
    INSERT INTO public.refuels (
      vehicle_id, user_id, odometer, liters, total_cost, fuel_type,
      km_per_liter, price_per_liter, km_driven, notes, date, created_at,
      inherited_from_transfer_id
    )
    SELECT
      v_new_vehicle_id, p_buyer_id, r.odometer, r.liters,
      CASE WHEN v_transfer.include_costs THEN r.total_cost ELSE 0 END,
      r.fuel_type, r.km_per_liter,
      CASE WHEN v_transfer.include_costs THEN r.price_per_liter ELSE NULL END,
      r.km_driven,
      CASE WHEN v_transfer.include_notes THEN r.notes ELSE NULL END,
      r.date, r.created_at,
      v_transfer.id
    FROM public.refuels r
    WHERE r.vehicle_id = v_source.id;
  END IF;

  v_attachments := '[]'::jsonb;

  IF v_transfer.include_maintenances THEN
    -- O id novo é gerado antes do INSERT para guardar o mapeamento
    -- antigo → novo, que os anexos usam. gen_random_uuid() é volátil, então o
    -- CTE src é materializado uma vez só e os dois lados enxergam o mesmo id.
    WITH src AS (
      SELECT m.*, gen_random_uuid() AS new_id
      FROM public.maintenances m
      WHERE m.vehicle_id = v_source.id
    ),
    ins AS (
      INSERT INTO public.maintenances (
        id, vehicle_id, user_id, types, date, odometer, total_cost, shop,
        notes, reminders, created_at, inherited_from_transfer_id
      )
      SELECT
        s.new_id, v_new_vehicle_id, p_buyer_id, s.types, s.date, s.odometer,
        CASE WHEN v_transfer.include_costs THEN s.total_cost ELSE 0 END,
        s.shop,
        CASE WHEN v_transfer.include_notes THEN s.notes ELSE NULL END,
        s.reminders, s.created_at, v_transfer.id
      FROM src s
      RETURNING id
    )
    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'source_path', a.storage_path,
          'new_maintenance_id', s.new_id,
          'file_name', a.file_name,
          'mime_type', a.mime_type,
          'size_bytes', a.size_bytes
        )
        ORDER BY a.created_at
      ),
      '[]'::jsonb
    )
    INTO v_attachments
    FROM src s
    JOIN ins ON ins.id = s.new_id
    JOIN public.maintenance_attachments a ON a.maintenance_id = s.id
    WHERE v_transfer.include_attachments;
  END IF;

  UPDATE public.vehicles
     SET is_active = false, sold_at = now()
   WHERE id = v_source.id;

  UPDATE public.vehicle_transfers
     SET status = 'accepted',
         to_user_id = p_buyer_id,
         accepted_at = now(),
         new_vehicle_id = v_new_vehicle_id
   WHERE id = v_transfer.id;

  RETURN jsonb_build_object(
    'vehicle_id', v_new_vehicle_id,
    'attachments', v_attachments
  );
END;
$$;

-- Só o service role executa. O Supabase concede EXECUTE a anon/authenticated
-- por padrão em funções novas do schema public, então o REVOKE explícito é
-- necessário.
REVOKE ALL ON FUNCTION public.accept_vehicle_transfer(TEXT, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_vehicle_transfer(TEXT, UUID)
  TO service_role;
