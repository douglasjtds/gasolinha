-- Anexos de manutenção (nota de serviço): até 3 arquivos por manutenção,
-- imagem (já comprimida no cliente) ou PDF, no bucket privado
-- maintenance-attachments. Caminho: {user_id}/{maintenance_id}/{uuid}.{ext}.
--
-- O limite de 3 não depende de plano e espelha
-- MAX_ATTACHMENTS_PER_MAINTENANCE em lib/maintenance-attachments.ts.
-- Mantenha os dois sincronizados.

BEGIN;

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

COMMIT;
