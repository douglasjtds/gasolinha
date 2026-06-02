-- Fecha a brecha residual de escalonamento de plano (Vuln 1).
--
-- O guard original (protect_profile_plan.sql) só cobria BEFORE UPDATE. Como a RLS
-- de profiles era FOR ALL, um usuário autenticado ainda conseguia DELETE da própria
-- linha (perdendo os dados via cascade) e depois INSERT de uma nova linha com
-- plan='enterprise' — o INSERT não tinha guarda. Aqui fechamos os dois flancos:
--
--   1. O trigger de proteção passa a cobrir INSERT E UPDATE.
--   2. A RLS de profiles deixa de permitir INSERT/DELETE pelo cliente. A criação do
--      profile já é feita pelo trigger handle_new_user (SECURITY DEFINER, ignora RLS)
--      e a exclusão deve vir só do cascade de auth.users. Todo acesso do app a
--      profiles é SELECT, então remover INSERT/DELETE não quebra nenhuma feature.

BEGIN;

-- 1. Guard de plano agora cobre INSERT além de UPDATE.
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

-- 2. Cliente só lê e atualiza a própria linha; sem INSERT/DELETE.
DROP POLICY IF EXISTS "Users manage own profile" ON profiles;

CREATE POLICY "profiles_select_own"
  ON profiles FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY "profiles_update_own"
  ON profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

COMMIT;
