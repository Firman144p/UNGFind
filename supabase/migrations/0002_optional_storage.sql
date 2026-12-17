-- UNG Find — Optional Private Supabase Storage Bucket & Policies
-- Run this migration ONLY if enabling optional report photo uploads.
-- Core reporting and claiming flows work without creating this bucket.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'report-photos',
  'report-photos',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE
SET
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

DROP POLICY IF EXISTS "UNG users read photos for viewable reports" ON storage.objects;
CREATE POLICY "UNG users read photos for viewable reports"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'report-photos'
    AND public.is_ung_user()
    AND (
      (storage.foldername(name))[1] = 'reports'
      AND (
        (storage.foldername(name))[2] = auth.uid()::text
        OR public.is_ung_admin()
        OR EXISTS (
          SELECT 1
          FROM public.reports r
          WHERE r.image_path = name
            AND r.status IN ('Active', 'Claim Submitted', 'Resolved')
        )
      )
    )
  );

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

DROP POLICY IF EXISTS "Owner or admin can delete report photos" ON storage.objects;
CREATE POLICY "Owner or admin can delete report photos"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'report-photos'
    AND public.is_ung_user()
    AND (
      (storage.foldername(name))[2] = auth.uid()::text
      OR public.is_ung_admin()
    )
  );
