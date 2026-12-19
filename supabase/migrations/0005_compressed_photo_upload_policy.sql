-- UNG Find: allow original selections up to 5 MiB in the client, while
-- storing only private, compressed WebP files no larger than 1 MiB.
-- Re-run safely on projects that already have the report-photos bucket.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('report-photos', 'report-photos', false, 1048576, ARRAY['image/webp'])
ON CONFLICT (id) DO UPDATE
SET
  public = false,
  file_size_limit = 1048576,
  allowed_mime_types = ARRAY['image/webp'];

-- The app writes to reports/<auth user id>/<report id>/<file>.webp.
-- Keep uploads private and limited to the authenticated UNG user's own folder.
DROP POLICY IF EXISTS "Verified UNG users upload own report photos" ON storage.objects;
CREATE POLICY "Verified UNG users upload own report photos"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'report-photos'
    AND public.is_ung_user()
    AND (storage.foldername(name))[1] = 'reports'
    AND (storage.foldername(name))[2] = auth.uid()::text
  );
