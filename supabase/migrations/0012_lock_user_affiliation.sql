-- UNG Find — Migration 0012: Lock User Affiliation / Role Against Self-Customization
-- Safe to run multiple times (idempotent) in the Supabase SQL Editor.
-- Prevents regular users / students from changing their own affiliation (Mahasiswa/Dosen/Staf)
-- or spoofing sender_affiliation inside Room Chat messages.

-- 1. Enforce affiliation immutability for non-admin users in protect_profile_fields()
CREATE OR REPLACE FUNCTION public.protect_profile_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();

  IF TG_OP = 'INSERT' THEN
    IF NOT public.is_ung_admin() THEN
      NEW.role := 'member';
      NEW.affiliation := 'student';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NOT public.is_ung_admin() THEN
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

-- 2. Reset any existing non-admin @mahasiswa.ung.ac.id accounts previously self-changed
--    to 'lecturer' or 'staff' back to 'student'.
UPDATE public.profiles p
SET affiliation = 'student',
    updated_at = now()
WHERE lower(split_part(btrim(p.email), '@', 2)) = 'mahasiswa.ung.ac.id'
  AND p.role <> 'admin'
  AND p.affiliation <> 'student'
  AND NOT EXISTS (
    SELECT 1 FROM public.admin_accounts a WHERE a.user_id = p.id
  );

-- 3. Derive sender_affiliation server-side on Room Chat inserts so students cannot
--    spoof 'lecturer' or 'staff' via direct API requests.
CREATE OR REPLACE FUNCTION public.set_chat_message_sender_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_affiliation text;
BEGIN
  SELECT p.affiliation INTO v_affiliation
  FROM public.profiles p
  WHERE p.id = NEW.sender_id;

  IF v_affiliation IN ('student', 'lecturer', 'staff') THEN
    NEW.sender_affiliation := v_affiliation;
  ELSE
    NEW.sender_affiliation := 'student';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.set_chat_message_sender_fields() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_set_chat_message_sender_fields ON public.chat_messages;
CREATE TRIGGER trg_set_chat_message_sender_fields
  BEFORE INSERT ON public.chat_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.set_chat_message_sender_fields();
