-- UNG Find — Migration 0015: Ensure firmanpratama144p@gmail.com Admin Access (Idempotent)
-- Safe to run multiple times in the Supabase SQL Editor.
-- Grants full Administrator privileges to firmanpratama144p@gmail.com (via Google OAuth,
-- Magic Link, or Email/Password) while keeping visitor workflows login-free.

-- 1. Designated admin email helper
CREATE OR REPLACE FUNCTION public.is_designated_admin_email(email_text text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT lower(btrim(coalesce(email_text, ''))) = 'firmanpratama144p@gmail.com';
$$;

-- 2. Allow UNG domain and designated admin email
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
        OR domain = 'ung.ac.id'
        OR right(domain, 10) = '.ung.ac.id'
        OR full_email = 'firmanpratama144p@gmail.com'
      FROM parsed
    );
$$;

-- 3. Strict authenticated user helper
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
      AND (
        public.is_ung_email(u.email)
        OR public.is_designated_admin_email(u.email)
      )
      AND lower(coalesce(auth.jwt() ->> 'email', '')) = lower(u.email)
  );
$$;

-- 4. Administrator role helper (checks designated email, admin_accounts table, or app_metadata)
CREATE OR REPLACE FUNCTION public.is_ung_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT
    public.is_ung_user()
    AND (
      public.is_designated_admin_email(auth.jwt() ->> 'email')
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
GRANT EXECUTE ON FUNCTION public.is_ung_user() TO anon, authenticated;

REVOKE ALL ON FUNCTION public.is_ung_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_ung_admin() TO anon, authenticated;

-- 5. Allow SQL Editor / service_role / bootstrap trigger (when auth.uid() IS NULL)
--    to promote profiles while still blocking regular authenticated non-admins.
CREATE OR REPLACE FUNCTION public.protect_profile_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_system_context boolean :=
    auth.uid() IS NULL OR current_setting('app.admin_bootstrap_rpc', true) = '1';
BEGIN
  NEW.updated_at := now();

  IF TG_OP = 'INSERT' THEN
    IF NOT v_is_system_context AND NOT public.is_ung_admin() THEN
      NEW.role := 'member';
      NEW.affiliation := 'student';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NOT v_is_system_context AND NOT public.is_ung_admin() THEN
      IF NEW.role IS DISTINCT FROM OLD.role THEN
        RAISE EXCEPTION 'Unauthorized: role cannot be modified by user.';
      END IF;
      IF NEW.affiliation IS DISTINCT FROM OLD.affiliation THEN
        RAISE EXCEPTION 'Unauthorized: affiliation cannot be modified by user.';
      END IF;
      IF NEW.id IS DISTINCT FROM OLD.id OR NEW.email IS DISTINCT FROM OLD.email THEN
        RAISE EXCEPTION 'Unauthorized: profile identity cannot be modified.';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_profile_fields() FROM PUBLIC;

-- 6. Keep profiles email constraint aligned
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_email_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_email_check
  CHECK (
    public.is_ung_email(email)
    OR public.is_designated_admin_email(email)
  ) NOT VALID;

-- 7. Automatically register firmanpratama144p@gmail.com in admin_accounts & promote profile on sign-in
CREATE OR REPLACE FUNCTION public.bootstrap_designated_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF NEW.email_confirmed_at IS NOT NULL
    AND public.is_designated_admin_email(NEW.email)
  THEN
    PERFORM set_config('app.admin_bootstrap_rpc', '1', true);

    INSERT INTO public.admin_accounts (user_id, granted_by, notes)
    VALUES (NEW.id, 'migration_0015', 'Designated administrator account')
    ON CONFLICT (user_id) DO NOTHING;

    UPDATE public.profiles
    SET role = 'admin', updated_at = now()
    WHERE id = NEW.id AND role <> 'admin';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.bootstrap_designated_admin() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_bootstrap_designated_admin ON auth.users;
CREATE TRIGGER trg_bootstrap_designated_admin
  AFTER INSERT OR UPDATE OF email, email_confirmed_at ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.bootstrap_designated_admin();

-- 8. Seed immediately if firmanpratama144p@gmail.com already exists in auth.users
SELECT set_config('app.admin_bootstrap_rpc', '1', true);

INSERT INTO public.admin_accounts (user_id, granted_by, notes)
SELECT
  u.id,
  'migration_0015',
  'Designated administrator account'
FROM auth.users u
WHERE public.is_designated_admin_email(u.email)
  AND u.email_confirmed_at IS NOT NULL
ON CONFLICT (user_id) DO NOTHING;

UPDATE public.profiles p
SET role = 'admin', updated_at = now()
FROM auth.users u
WHERE p.id = u.id
  AND public.is_designated_admin_email(u.email)
  AND u.email_confirmed_at IS NOT NULL
  AND p.role <> 'admin';
