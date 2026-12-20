-- UNG Find — Migration 0010: Allow Reporters and Admins to Delete Reports
-- Safe to run multiple times (idempotent) in the Supabase SQL Editor.
-- Allows reporters to delete their own reports when canceled or entered incorrectly
-- (before a claim is submitted or handover is completed), while admins can delete any report.

-- 1. Ensure audit_logs action_type constraint supports both deletions and auto-close.
ALTER TABLE public.admin_audit_logs
  DROP CONSTRAINT IF EXISTS admin_audit_logs_action_type_check;
ALTER TABLE public.admin_audit_logs
  ADD CONSTRAINT admin_audit_logs_action_type_check CHECK (
    action_type IN (
      'REPORT_MODERATED',
      'CLAIM_MODERATED',
      'HANDOVER_RECORDED',
      'REPORT_DELETED',
      'CLAIM_DELETED',
      'AUTO_CLOSE_STALE_REPORTS'
    )
  );

-- 2. Re-apply administrator delete policies idempotently.
DROP POLICY IF EXISTS "Admins can delete reports" ON public.reports;
CREATE POLICY "Admins can delete reports"
  ON public.reports
  FOR DELETE
  TO authenticated
  USING (public.is_ung_admin());

DROP POLICY IF EXISTS "Admins can delete private report details" ON public.report_private_details;
CREATE POLICY "Admins can delete private report details"
  ON public.report_private_details
  FOR DELETE
  TO authenticated
  USING (public.is_ung_admin());

-- 3. Allow verified reporters to delete their own unresolved reports (no active claim / handover).
DROP POLICY IF EXISTS "Reporters can delete own unresolved reports" ON public.reports;
CREATE POLICY "Reporters can delete own unresolved reports"
  ON public.reports
  FOR DELETE
  TO authenticated
  USING (
    public.is_ung_user()
    AND reporter_id = auth.uid()
    AND status IN ('Pending Review', 'More Information Needed', 'Active', 'Rejected')
  );

-- 4. Keep admin audit logging on delete (skipped automatically for reporter self-deletes).
CREATE OR REPLACE FUNCTION public.audit_report_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND public.is_ung_admin() THEN
    INSERT INTO public.admin_audit_logs (
      actor_id,
      actor_email,
      action_type,
      target_type,
      target_id,
      previous_status,
      new_status,
      note
    ) VALUES (
      auth.uid(),
      lower(coalesce(auth.jwt() ->> 'email', '')),
      'REPORT_DELETED',
      'report',
      OLD.id,
      OLD.status,
      'Deleted',
      'Laporan dihapus oleh administrator: ' || OLD.title || ' (#' || OLD.case_code || ')'
    );
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_report_delete ON public.reports;
CREATE TRIGGER trg_audit_report_delete
  AFTER DELETE ON public.reports
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_report_delete();
