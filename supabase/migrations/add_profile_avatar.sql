-- Foto de perfil: profiles.avatar_path aponta para um arquivo no bucket
-- público `avatars`, em {user_id}/{uuid}.jpg. Público porque a foto aparece no
-- header de toda tela e URL assinada expira; o uuid no caminho não é
-- adivinhável e muda a cada troca, o que também resolve o cache.
--
-- Guarda o caminho, não a URL: a URL pública sai de getPublicUrl no cliente.
-- Sem avatar_path, a tela usa a foto do Google (user_metadata), se houver.
--
-- Os limites do bucket espelham MAX_AVATAR_BYTES e AVATAR_MIME_TYPES em
-- lib/avatar.ts. Mantenha os dois sincronizados.

BEGIN;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_path TEXT;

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

COMMIT;
