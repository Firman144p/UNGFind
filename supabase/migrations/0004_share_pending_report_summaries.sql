-- Share public report summaries with verified UNG accounts while admin review is pending.
-- Reporter contact information and private verification notes stay behind their own RLS policies.
DROP POLICY IF EXISTS "UNG users view published reports, own reports, or admins view all"
  ON public.reports;
CREATE POLICY "UNG users view published reports, own reports, or admins view all"
  ON public.reports
  FOR SELECT
  TO authenticated
  USING (
    public.is_ung_user()
    AND (
      status IN ('Pending Review', 'Active', 'Claim Submitted', 'Resolved')
      OR reporter_id = auth.uid()
      OR public.is_ung_admin()
    )
  );

DROP POLICY IF EXISTS "UNG users read photos for viewable reports" ON storage.objects;
CREATE POLICY "UNG users read photos for viewable reports"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'report-photos'
    AND public.is_ung_user()
    AND (storage.foldername(name))[1] = 'reports'
    AND (
      (storage.foldername(name))[2] = auth.uid()::text
      OR public.is_ung_admin()
      OR EXISTS (
        SELECT 1
        FROM public.reports r
        WHERE r.image_path = name
          AND r.status IN ('Pending Review', 'Active', 'Claim Submitted', 'Resolved')
      )
    )
  );

