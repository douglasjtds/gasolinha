-- Reforça integridade cruzada: garante que refuels.vehicle_id e
-- maintenances.vehicle_id sempre pertencem ao mesmo user_id da linha.
-- As policies de RLS validam apenas user_id = auth.uid() na própria
-- linha, mas não impedem que vehicle_id aponte para o veículo de
-- outro usuário. Esta trigger fecha essa lacuna no nível do banco.

BEGIN;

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

DROP TRIGGER IF EXISTS enforce_vehicle_ownership_on_refuels ON refuels;
CREATE TRIGGER enforce_vehicle_ownership_on_refuels
  BEFORE INSERT OR UPDATE ON refuels
  FOR EACH ROW EXECUTE FUNCTION public.check_vehicle_belongs_to_user();

DROP TRIGGER IF EXISTS enforce_vehicle_ownership_on_maintenances ON maintenances;
CREATE TRIGGER enforce_vehicle_ownership_on_maintenances
  BEFORE INSERT OR UPDATE ON maintenances
  FOR EACH ROW EXECUTE FUNCTION public.check_vehicle_belongs_to_user();

COMMIT;
