-- =====================================================================
-- LabControl UG - Bucket de Storage para firmas (solo Supabase)
-- MiPerfil.jsx sube `firma_<admin_id>.<ext>` al bucket `firmas_admin` y
-- usa getPublicUrl, por lo que el bucket es publico (lectura por URL).
-- Depende del esquema `storage` de Supabase: no se puede ejecutar en un
-- Postgres plano.
-- TODO(verificar): confirmar en el proyecto real que el bucket se llama
-- `firmas_admin`, es publico y no tiene limites de tamano/MIME definidos.
-- =====================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('firmas_admin', 'firmas_admin', true, 1048576, ARRAY['image/png', 'image/jpeg'])
ON CONFLICT (id) DO NOTHING;

-- Un admin solo sube/sobrescribe su propio archivo (upsert: true requiere
-- INSERT y UPDATE). La lectura publica no necesita politica en bucket publico.
DROP POLICY IF EXISTS firmas_insert_propia ON storage.objects;
CREATE POLICY firmas_insert_propia ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'firmas_admin'
    AND name LIKE 'firma_' || (SELECT auth.uid())::text || '.%'
    AND COALESCE((auth.jwt()->'app_metadata'->>'demo') = 'true', false) = false
  );

DROP POLICY IF EXISTS firmas_update_propia ON storage.objects;
CREATE POLICY firmas_update_propia ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'firmas_admin'
    AND name LIKE 'firma_' || (SELECT auth.uid())::text || '.%'
    AND COALESCE((auth.jwt()->'app_metadata'->>'demo') = 'true', false) = false
  )
  WITH CHECK (
    bucket_id = 'firmas_admin'
    AND name LIKE 'firma_' || (SELECT auth.uid())::text || '.%'
    AND COALESCE((auth.jwt()->'app_metadata'->>'demo') = 'true', false) = false
  );
