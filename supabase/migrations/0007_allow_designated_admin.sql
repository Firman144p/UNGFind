-- UNG Find — Migration 0007: Designated Google Admin Account & Admin Delete Policies
-- Safe to run on existing Supabase databases where previous migrations were applied.
-- Enables the designated verified Google account to sign in with full administrator privileges
-- while keeping campus member access strictly limited to @mahasiswa.ung.ac.id.

-- 1. Update email eligibility helper:
--    @mahasiswa.ung.ac.id OR the explicitly designated administrator Google account.
CREATE OR REPLACE FUNCTION public.is_ung_email(email_text text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT
    email_text IS NOT NULL
    AND btrim(email_text) ~ '^[^@\s]+@[^@\s]+$'
    AND (
      WITH parsed AS (
        SELECT
          lower(btrim(email_text)) AS full_email,
          lower(split_part(btrim(email_text), '@', 2)) AS domain
      )
      SELECT
        domain = 'mahasiswa.ung.ac.id'
        OR full_email = 'firmanpratama144p@gmail.com'
      FROM parsed
    );
$$;

-- 2. Keep user verification strict: requires confirmed email matching JWT claim.
CREATE OR REPLACE FUNCTION public.is_ung_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = auth.uid()
      AND u.email_confirmed_at IS NOT NULL
      AND public.is_ung_email(u.email)
      AND lower(coalesce(auth.jwt() ->> 'email', '')) = lower(u.email)
  );
$$;

-- 3. Grant admin access to verified accounts in admin_accounts, app_metadata,
--    or the explicitly designated administrator Google email.
CREATE OR REPLACE FUNCTION public.is_ung_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    public.is_ung_user()
    AND (
      lower(coalesce(auth.jwt() ->> 'email', '')) = 'firmanpratama144p@gmail.com'
      OR EXISTS (
        SELECT 1
        FROM public.admin_accounts a
        WHERE a.user_id = auth.uid()
      )
      OR coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
      OR coalesce((auth.jwt() -> 'app_metadata' ->> 'admin')::boolean, false) = true
    );
$$;

REVOKE ALL ON FUNCTION public.is_ung_user() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_ung_user() TO authenticated;

REVOKE ALL ON FUNCTION public.is_ung_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_ung_admin() TO authenticated;

-- 4. Seed public.admin_accounts if the designated account already exists in auth.users.
INSERT INTO public.admin_accounts (user_id, granted_by, notes)
SELECT
  u.id,
  'migration_0007',
  'Designated primary administrator account'
FROM auth.users u
WHERE lower(u.email) = 'firmanpratama144p@gmail.com'
  AND u.email_confirmed_at IS NOT NULL
ON CONFLICT (user_id) DO NOTHING;

-- 5. Expand audit log action_type constraint to support deletions.
ALTER TABLE public.admin_audit_logs
  DROP CONSTRAINT IF EXISTS admin_audit_logs_action_type_check;
ALTER TABLE public.admin_audit_logs
  ADD CONSTRAINT admin_audit_logs_action_type_check CHECK (
    action_type IN (
      'REPORT_MODERATED',
      'CLAIM_MODERATED',
      'HANDOVER_RECORDED',
      'REPORT_DELETED',
      'CLAIM_DELETED'
    )
  );

-- 6. Allow verified administrators to delete reports, private report details, and claims.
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

DROP POLICY IF EXISTS "Admins can delete claims" ON public.claims;
CREATE POLICY "Admins can delete claims"
  ON public.claims
  FOR DELETE
  TO authenticated
  USING (public.is_ung_admin());

-- 7. Record immutable audit entries whenever an administrator deletes a report or claim.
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

CREATE OR REPLACE FUNCTION public.audit_claim_delete()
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
      'CLAIM_DELETED',
      'claim',
      OLD.id,
      OLD.status,
      'Deleted',
      'Klaim dihapus oleh administrator: ' || OLD.report_title || ' (#' || OLD.claim_code || ')'
    );
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_claim_delete ON public.claims;
CREATE TRIGGER trg_audit_claim_delete
  AFTER DELETE ON public.claims
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_claim_delete();

-- 8. Keep profile email constraint aligned with updated public.is_ung_email.
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_email_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_email_check CHECK (public.is_ung_email(email)) NOT VALID;

ALTER TABLE public.report_private_details
  DROP CONSTRAINT IF EXISTS report_private_details_reporter_email_check;
ALTER TABLE public.report_private_details
  ADD CONSTRAINT report_private_details_reporter_email_check CHECK (public.is_ung_email(reporter_email)) NOT VALID;

ALTER TABLE public.claims
  DROP CONSTRAINT IF EXISTS claims_claimant_email_check;
ALTER TABLE public.claims
  ADD CONSTRAINT claims_claimant_email_check CHECK (public.is_ung_email(claimant_email)) NOT VALID;
