-- Protege a coluna profiles.plan contra escrita pelo cliente (Vuln 1).
-- A RLS de profiles é FOR ALL com WITH CHECK de owner, sem granularidade de
-- coluna — sem este trigger qualquer usuário logado se autopromove a 'enterprise'
-- via DevTools, neutralizando os triggers de limite de refuels/maintenances.
-- Mudanças de plano devem vir só do service role ou de conexão admin direta.

BEGIN;

CREATE OR REPLACE FUNCTION public.protect_profile_plan()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  jwt_role TEXT;
BEGIN
  IF NEW.plan IS DISTINCT FROM OLD.plan THEN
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
  BEFORE UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_plan();

COMMIT;
