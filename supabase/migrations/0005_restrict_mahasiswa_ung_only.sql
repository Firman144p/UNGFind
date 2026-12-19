-- UNG Find — Migration: Restrict access strictly to @mahasiswa.ung.ac.id Google accounts
-- Safe to run on existing Supabase databases where previous migrations were applied.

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
        SELECT lower(split_part(btrim(email_text), '@', 2)) AS domain
      )
      SELECT
        domain = 'mahasiswa.ung.ac.id'
      FROM parsed
    );
$$;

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

-- Re-verify CHECK constraints reference public.is_ung_email(email)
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
