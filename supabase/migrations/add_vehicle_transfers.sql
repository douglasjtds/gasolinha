-- Transferência de propriedade de veículo (vendedor → comprador, com histórico).
--
-- O aceite cria um veículo novo na conta do comprador e COPIA os abastecimentos
-- e manutenções escolhidos pelo vendedor, marcados com
-- inherited_from_transfer_id. O veículo do vendedor vira "vendido"
-- (is_active = false, sold_at) e fica só leitura na conta dele.
--
-- Regras que vivem aqui, no banco:
--   * registros herdados não contam no limite de plano (§7);
--   * o cliente não forja inherited_from_transfer_id, não edita nem apaga
--     herdados (exceto o lembrete de manutenção) e não mexe em veículo vendido;
--   * o aceite é uma função transacional, executável só pelo service role.
--
-- Idempotente: pode rodar de novo sem erro. Rodar no dev e, ANTES do merge
-- dev→main, no projeto de prod (migration de prod é manual).

BEGIN;

-- ============================================================
-- Tabela vehicle_transfers
-- ============================================================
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
-- transferred_from_vehicle_id sem FK de propósito: o vendedor pode apagar a
-- conta (e o veículo de origem junto) sem levar o do comprador.
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS sold_at TIMESTAMPTZ;
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS transferred_from_vehicle_id UUID;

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
-- Limites de plano (§7): herdados não contam
-- ============================================================
-- A linha herdada só nasce pelo aceite (service role); o cliente que tentar
-- forjar a coluna é barrado por protect_transferred_records, que roda depois
-- deste (triggers BEFORE disparam em ordem alfabética: enforce_* < protect_*).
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

COMMIT;
