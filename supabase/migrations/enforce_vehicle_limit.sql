-- Reforça o limite de veículos server-side (Vuln 2).
-- O limite de veículos só era validado no cliente
-- (app/(app)/vehicles/new/page.tsx), permitindo bypass via SDK/DevTools.
-- As tabelas irmãs refuels/maintenances já tinham trigger server-side; vehicles
-- ficou de fora. Aqui o banco passa a ser a fonte da verdade também para vehicles.
--
-- IMPORTANTE: estes limites espelham lib/plans.ts (vehicleLimit).
-- free=1, basic=2, pro=4, enterprise=ilimitado. Mantenha os dois sincronizados.
--
-- Diferente de refuels/maintenances, vehicles tem is_active e o cliente conta só
-- ativos. Por isso guardamos INSERT E UPDATE (fecha o bypass "desativa atual ->
-- insere novo -> reativa antigo") e excluímos a própria linha da contagem para
-- não barrar edições de um veículo já existente.

BEGIN;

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

DROP TRIGGER IF EXISTS enforce_vehicle_limit ON vehicles;
CREATE TRIGGER enforce_vehicle_limit
  BEFORE INSERT OR UPDATE ON vehicles
  FOR EACH ROW EXECUTE FUNCTION public.check_vehicle_limit();

COMMIT;
