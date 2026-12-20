-- UNG Find — Migration 0016: Reporter Case Resolution & Persistent Profile Display Name
-- Safe to run multiple times (idempotent) in the Supabase SQL Editor.

-- 1. Update guard_report_updates() so reporters (guest token or auth owner) can mark
--    their own unresolved report as 'Resolved' when the item has been returned.
CREATE OR REPLACE FUNCTION public.guard_report_updates()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_is_guest_rpc boolean := current_setting('app.guest_report_rpc', true) = '1';
  v_is_guest_resolve boolean := current_setting('app.guest_report_resolve', true) = '1';
BEGIN
  NEW.updated_at := now();

  IF public.is_ung_admin() THEN
    IF NEW.status IS DISTINCT FROM OLD.status OR NEW.admin_note IS DISTINCT FROM OLD.admin_note THEN
      NEW.reviewed_by := auth.uid();
      NEW.reviewed_by_email := v_actor_email;
      NEW.reviewed_at := now();
    END IF;

    IF NEW.status = 'Resolved' AND (OLD.status IS DISTINCT FROM 'Resolved' OR NEW.handover_date IS DISTINCT FROM OLD.handover_date) THEN
      NEW.resolved_by := auth.uid();
      NEW.resolved_by_email := v_actor_email;
      NEW.resolved_at := now();
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status OR NEW.handover_date IS DISTINCT FROM OLD.handover_date THEN
      INSERT INTO public.admin_audit_logs (
        actor_id,
        actor_email,
        action_type,
        target_type,
        target_id,
        previous_status,
        new_status,
        note,
        handover_date
      ) VALUES (
        auth.uid(),
        v_actor_email,
        CASE WHEN NEW.status = 'Resolved' THEN 'HANDOVER_RECORDED' ELSE 'REPORT_MODERATED' END,
        'report',
        NEW.id,
        OLD.status,
        NEW.status,
        NEW.admin_note,
        NEW.handover_date
      );
    END IF;

    RETURN NEW;
  END IF;

  IF NOT v_is_guest_rpc AND OLD.reporter_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Unauthorized: only the report owner or an administrator can update this report.';
  END IF;

  -- Allow reporter to mark their own open report as Resolved via resolve_own_report()
  IF v_is_guest_resolve AND NEW.status = 'Resolved' THEN
    IF OLD.status NOT IN ('Pending Review', 'More Information Needed', 'Active', 'Claim Submitted') THEN
      RAISE EXCEPTION 'Report status "%" can no longer be marked resolved.', OLD.status;
    END IF;

    IF NEW.reporter_id IS DISTINCT FROM OLD.reporter_id
       OR NEW.owner_token IS DISTINCT FROM OLD.owner_token
       OR NEW.case_code IS DISTINCT FROM OLD.case_code
       OR NEW.type IS DISTINCT FROM OLD.type
       OR NEW.admin_note IS DISTINCT FROM OLD.admin_note
       OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
       OR NEW.reviewed_by_email IS DISTINCT FROM OLD.reviewed_by_email
       OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at THEN
      RAISE EXCEPTION 'Unauthorized: protected report fields cannot be modified.';
    END IF;

    RETURN NEW;
  END IF;

  IF OLD.status NOT IN ('Pending Review', 'More Information Needed', 'Active') THEN
    RAISE EXCEPTION 'Report status "%" can no longer be edited.', OLD.status;
  END IF;

  IF OLD.status = 'More Information Needed' AND NEW.status NOT IN ('Pending Review', 'More Information Needed') THEN
    RAISE EXCEPTION 'Resubmitted reports return to Pending Review.';
  ELSIF OLD.status <> 'More Information Needed' AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'Unauthorized: only administrators can change report status.';
  END IF;

  IF NEW.reporter_id IS DISTINCT FROM OLD.reporter_id
     OR NEW.owner_token IS DISTINCT FROM OLD.owner_token
     OR NEW.case_code IS DISTINCT FROM OLD.case_code
     OR NEW.type IS DISTINCT FROM OLD.type
     OR NEW.admin_note IS DISTINCT FROM OLD.admin_note
     OR NEW.handover_date IS DISTINCT FROM OLD.handover_date
     OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
     OR NEW.reviewed_by_email IS DISTINCT FROM OLD.reviewed_by_email
     OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
     OR NEW.resolved_by IS DISTINCT FROM OLD.resolved_by
     OR NEW.resolved_by_email IS DISTINCT FROM OLD.resolved_by_email
     OR NEW.resolved_at IS DISTINCT FROM OLD.resolved_at THEN
    RAISE EXCEPTION 'Unauthorized: protected report fields cannot be modified.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_report_updates() FROM PUBLIC;

-- 2. RPC for the original reporter (guest token OR authenticated user) to mark a case as Resolved
CREATE OR REPLACE FUNCTION public.resolve_own_report(
  p_report_id text,
  p_owner_token text DEFAULT NULL,
  p_handover_date text DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rep record;
  v_handover_date text;
  v_actor_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
BEGIN
  SELECT id, status, reporter_id, owner_token
  INTO v_rep
  FROM public.reports
  WHERE id = p_report_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Laporan tidak ditemukan.';
  END IF;

  IF NOT (
    public.is_ung_admin()
    OR (auth.uid() IS NOT NULL AND v_rep.reporter_id = auth.uid())
    OR (
      p_owner_token IS NOT NULL
      AND char_length(p_owner_token) >= 16
      AND v_rep.owner_token = p_owner_token
    )
  ) THEN
    RAISE EXCEPTION 'Unauthorized: hanya pelapor asli atau administrator yang dapat menyelesaikan kasus ini.';
  END IF;

  IF v_rep.status = 'Resolved' THEN
    RAISE EXCEPTION 'Laporan ini sudah berstatus Selesai.';
  END IF;

  IF v_rep.status = 'Rejected' THEN
    RAISE EXCEPTION 'Laporan yang sudah ditolak tidak dapat ditandai selesai.';
  END IF;

  IF p_handover_date IS NOT NULL AND btrim(p_handover_date) ~ '^\d{4}-\d{2}-\d{2}$' THEN
    v_handover_date := btrim(p_handover_date);
  ELSE
    v_handover_date := to_char(now() AT TIME ZONE 'Asia/Makassar', 'YYYY-MM-DD');
  END IF;

  PERFORM set_config('app.guest_report_rpc', '1', true);
  PERFORM set_config('app.guest_report_resolve', '1', true);

  UPDATE public.reports
  SET
    status = 'Resolved',
    handover_date = v_handover_date,
    resolved_by = auth.uid(),
    resolved_by_email = CASE WHEN v_actor_email <> '' THEN v_actor_email ELSE 'Pelapor' END,
    resolved_at = now()
  WHERE id = p_report_id;

  RETURN v_handover_date;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_own_report(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_own_report(text, text, text) TO anon, authenticated;

-- 3. RPC for authenticated users/admins to save their custom display name permanently in profiles
CREATE OR REPLACE FUNCTION public.update_my_display_name(
  p_display_name text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_ung_user() THEN
    RAISE EXCEPTION 'Unauthorized: akun terverifikasi diperlukan untuk memperbarui nama profil.';
  END IF;

  v_clean := left(
    btrim(regexp_replace(coalesce(p_display_name, ''), '[[:cntrl:]]', ' ', 'g')),
    60
  );

  IF char_length(v_clean) < 2 THEN
    RAISE EXCEPTION 'Nama tampilan minimal terdiri dari 2 karakter.';
  END IF;

  UPDATE public.profiles
  SET
    display_name = v_clean,
    updated_at = now()
  WHERE id = auth.uid();

  RETURN v_clean;
END;
$$;

REVOKE ALL ON FUNCTION public.update_my_display_name(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_my_display_name(text) TO authenticated;
