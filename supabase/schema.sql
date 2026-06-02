-- Gasolinha Database Schema
-- Run this in the Supabase SQL Editor to create all tables

-- ============================================================
-- 1. Profiles (linked to auth.users)
-- ============================================================
CREATE TABLE profiles (
  id UUID PRIMARY KEY REFERENCES auth.users ON DELETE CASCADE,
  name TEXT,
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'basic', 'pro', 'enterprise')),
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
  SELECT plan INTO user_plan
  FROM public.profiles
  WHERE id = NEW.user_id;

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
  SELECT plan INTO user_plan
  FROM public.profiles
  WHERE id = NEW.user_id;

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

  SELECT plan INTO user_plan
  FROM public.profiles
  WHERE id = NEW.user_id;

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
