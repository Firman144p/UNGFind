-- UNG Find: allow one explicitly designated, Google-verified administrator
-- to use a personal Gmail account. All other accounts still require UNG email.
-- This migration safely provisions an existing account or the next verified login.

CREATE OR REPLACE FUNCTION public.is_designated_admin_email(email_text text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT lower(btrim(coalesce(email_text, ''))) = 'firmanpratama144p@gmail.com';
$$;

-- On sign-in, automatically add the designated verified identity to the
-- server-controlled administrator allowlist. Users cannot write this table.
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
    INSERT INTO public.admin_accounts (user_id, granted_by, notes)
    VALUES (NEW.id, 'system', 'Designated Google administrator account')
    ON CONFLICT (user_id) DO NOTHING;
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

-- Provision the account if Google Auth has already created it.
INSERT INTO public.admin_accounts (user_id, granted_by, notes)
SELECT u.id, 'system', 'Designated Google administrator account'
FROM auth.users u
WHERE u.email_confirmed_at IS NOT NULL
  AND public.is_designated_admin_email(u.email)
ON CONFLICT (user_id) DO NOTHING;

-- Keep all UNG-domain checks in place while allowing this verified admin user
-- through the shared authenticated RLS helper.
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
        OR (
          public.is_designated_admin_email(u.email)
          AND EXISTS (
            SELECT 1
            FROM public.admin_accounts a
            WHERE a.user_id = u.id
          )
        )
      )
      AND lower(coalesce(auth.jwt() ->> 'email', '')) = lower(u.email)
  );
$$;

REVOKE ALL ON FUNCTION public.is_ung_user() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_ung_user() TO authenticated;

-- The administrator needs a profile row for the normal app session flow.
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_email_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_email_check
  CHECK (
    public.is_ung_email(email)
    OR public.is_designated_admin_email(email)
  );
