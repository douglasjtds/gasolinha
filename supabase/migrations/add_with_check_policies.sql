-- Reforça RLS: adiciona WITH CHECK às policies FOR ALL para impedir que
-- INSERT/UPDATE gravem linhas atribuídas a outro usuário.

BEGIN;

-- profiles
DROP POLICY IF EXISTS "Users manage own profile" ON profiles;
CREATE POLICY "Users manage own profile"
  ON profiles FOR ALL
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- vehicles
DROP POLICY IF EXISTS "Users manage own vehicles" ON vehicles;
CREATE POLICY "Users manage own vehicles"
  ON vehicles FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- refuels
DROP POLICY IF EXISTS "Users manage own refuels" ON refuels;
CREATE POLICY "Users manage own refuels"
  ON refuels FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- upgrade_interests
DROP POLICY IF EXISTS "Users manage own upgrade interests" ON upgrade_interests;
CREATE POLICY "Users manage own upgrade interests"
  ON upgrade_interests FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- maintenances
DROP POLICY IF EXISTS "Users manage own maintenances" ON maintenances;
CREATE POLICY "Users manage own maintenances"
  ON maintenances FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

COMMIT;
