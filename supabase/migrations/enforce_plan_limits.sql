-- Reforça os limites de plano server-side. Cliente continua validando para UX,
-- mas o banco é a fonte da verdade — impede bypass via DevTools/state edit.
--
-- IMPORTANTE: estes limites espelham lib/plans.ts. Mantenha os dois sincronizados.
-- free=0/5 (manut./refuel), basic=3/100, pro=ilimitado, enterprise=ilimitado.
--
-- Usamos duas functions separadas (em vez de uma com TG_TABLE_NAME) porque
-- cada limite vem de um campo distinto do plano e SQL dinâmico para count()
-- prejudica a legibilidade. A duplicação aqui é mínima e intencional.

BEGIN;

-- ============================================================
-- check_maintenance_limit
-- ============================================================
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

DROP TRIGGER IF EXISTS enforce_maintenance_limit ON maintenances;
CREATE TRIGGER enforce_maintenance_limit
  BEFORE INSERT ON maintenances
  FOR EACH ROW EXECUTE FUNCTION public.check_maintenance_limit();

-- ============================================================
-- check_refuel_limit
-- ============================================================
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

DROP TRIGGER IF EXISTS enforce_refuel_limit ON refuels;
CREATE TRIGGER enforce_refuel_limit
  BEFORE INSERT ON refuels
  FOR EACH ROW EXECUTE FUNCTION public.check_refuel_limit();

COMMIT;
