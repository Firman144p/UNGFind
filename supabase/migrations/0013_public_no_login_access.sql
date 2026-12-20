-- UNG Find — Migration 0013: Public No-Login Access (Guest Mode + Protected Admin Panel)
-- Safe to run multiple times (idempotent) in the Supabase SQL Editor.
-- Allows students and visitors to use UNG Find immediately without logging in
-- (browse, report lost/found, claim found items, comment, room chat, direct chat)
-- using a per-browser guest UUID + secret owner_token, while keeping Panel Admin
-- strictly locked behind real Google OAuth (public.is_ung_admin()).

-- 1. Ensure optional columns from 0009 exist & add secret per-browser ownership token columns
ALTER TABLE public.reports
  ADD COLUMN IF NOT EXISTS owner_token text CHECK (owner_token IS NULL OR char_length(owner_token) BETWEEN 16 AND 128);

ALTER TABLE public.claims
  ADD COLUMN IF NOT EXISTS pickup_code text,
  ADD COLUMN IF NOT EXISTS pickup_code_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS owner_token text CHECK (owner_token IS NULL OR char_length(owner_token) BETWEEN 16 AND 128);

CREATE UNIQUE INDEX IF NOT EXISTS idx_claims_pickup_code_unique
  ON public.claims (pickup_code)
  WHERE pickup_code IS NOT NULL;

CREATE OR REPLACE FUNCTION public.generate_pickup_code()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code text;
  v_try integer := 0;
BEGIN
  LOOP
    v_try := v_try + 1;
    v_code := 'UNG-' || upper(
      substr(translate(replace(gen_random_uuid()::text, '-', ''), '01ioIO', '234567'), 1, 6)
    );
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.claims c WHERE c.pickup_code = v_code)
      OR v_try >= 20;
  END LOOP;
  RETURN v_code;
END;
$$;

REVOKE ALL ON FUNCTION public.generate_pickup_code() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.generate_pickup_code() FROM anon, authenticated;

-- 2. Dynamically drop foreign keys referencing auth.users(id) ONLY on guest-writable user-ID columns.
--    Admin/account tables (profiles, admin_accounts, user_restrictions, admin_audit_logs,
--    campus_announcements) keep their strict auth.users FKs intact.
DO $$
DECLARE
  rec record;
  target_pairs text[][] := ARRAY[
    ARRAY['reports', 'reporter_id'],
    ARRAY['report_private_details', 'reporter_id'],
    ARRAY['claims', 'claimant_id'],
    ARRAY['chat_messages', 'sender_id'],
    ARRAY['report_comments', 'author_id'],
    ARRAY['direct_threads', 'reporter_id'],
    ARRAY['direct_threads', 'participant_id'],
    ARRAY['direct_messages', 'sender_id']
  ];
  i integer;
BEGIN
  FOR i IN 1 .. array_length(target_pairs, 1) LOOP
    FOR rec IN
      SELECT c.conname
      FROM pg_constraint c
      JOIN pg_class rel ON rel.oid = c.conrelid
      JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
      JOIN pg_attribute att ON att.attrelid = c.conrelid AND att.attnum = ANY (c.conkey)
      WHERE nsp.nspname = 'public'
        AND c.contype = 'f'
        AND c.confrelid = 'auth.users'::regclass
        AND rel.relname = target_pairs[i][1]
        AND att.attname = target_pairs[i][2]
    LOOP
      EXECUTE format(
        'ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I',
        target_pairs[i][1],
        rec.conname
      );
    END LOOP;
  END LOOP;
END $$;

-- 3. Allow empty email '' or any valid email on guest-writable private/claim records
ALTER TABLE public.report_private_details
  DROP CONSTRAINT IF EXISTS report_private_details_reporter_email_check;
ALTER TABLE public.report_private_details
  ADD CONSTRAINT report_private_details_reporter_email_check CHECK (
    reporter_email = '' OR reporter_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  );

ALTER TABLE public.claims
  DROP CONSTRAINT IF EXISTS claims_claimant_email_check;
ALTER TABLE public.claims
  ADD CONSTRAINT claims_claimant_email_check CHECK (
    claimant_email = '' OR claimant_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  );

-- 4. Update guard triggers so SECURITY DEFINER guest RPCs can safely perform
--    token-verified updates while direct table UPDATEs stay strictly locked down.
CREATE OR REPLACE FUNCTION public.guard_report_updates()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_is_guest_rpc boolean := current_setting('app.guest_report_rpc', true) = '1';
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

CREATE OR REPLACE FUNCTION public.guard_claim_updates()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_is_guest_rpc boolean := current_setting('app.guest_claim_rpc', true) = '1';
BEGIN
  NEW.updated_at := now();

  IF public.is_ung_admin() THEN
    IF NEW.status = 'Approved' AND OLD.pickup_code IS NULL AND NEW.pickup_code IS NULL THEN
      NEW.pickup_code := public.generate_pickup_code();
    END IF;

    IF OLD.pickup_code IS NOT NULL AND NEW.pickup_code IS NULL THEN
      NEW.pickup_code := OLD.pickup_code;
    END IF;

    IF OLD.pickup_code_verified_at IS NOT NULL AND NEW.pickup_code_verified_at IS NULL THEN
      NEW.pickup_code_verified_at := OLD.pickup_code_verified_at;
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status OR NEW.admin_note IS DISTINCT FROM OLD.admin_note THEN
      NEW.reviewed_by := auth.uid();
      NEW.reviewed_by_email := v_actor_email;
      NEW.reviewed_at := now();
    END IF;

    IF NEW.status = 'Completed' AND (OLD.status IS DISTINCT FROM 'Completed' OR NEW.handover_date IS DISTINCT FROM OLD.handover_date) THEN
      NEW.handover_recorded_by := auth.uid();
      NEW.handover_recorded_by_email := v_actor_email;
      NEW.handover_recorded_at := now();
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
        CASE WHEN NEW.status = 'Completed' THEN 'HANDOVER_RECORDED' ELSE 'CLAIM_MODERATED' END,
        'claim',
        NEW.id,
        OLD.status,
        NEW.status,
        NEW.admin_note,
        NEW.handover_date
      );
    END IF;

    RETURN NEW;
  END IF;

  IF NOT v_is_guest_rpc AND OLD.claimant_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Unauthorized: only the claimant or an administrator can update this claim.';
  END IF;

  IF OLD.status <> 'More Information Needed' OR NEW.status <> 'Pending Review' THEN
    RAISE EXCEPTION 'Unauthorized: claims can only be updated when additional information is requested.';
  END IF;

  IF NEW.claimant_id IS DISTINCT FROM OLD.claimant_id
     OR NEW.owner_token IS DISTINCT FROM OLD.owner_token
     OR NEW.report_id IS DISTINCT FROM OLD.report_id
     OR NEW.claim_code IS DISTINCT FROM OLD.claim_code
     OR NEW.pickup_code IS DISTINCT FROM OLD.pickup_code
     OR NEW.pickup_code_verified_at IS DISTINCT FROM OLD.pickup_code_verified_at
     OR NEW.admin_note IS DISTINCT FROM OLD.admin_note
     OR NEW.handover_date IS DISTINCT FROM OLD.handover_date
     OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
     OR NEW.handover_recorded_by IS DISTINCT FROM OLD.handover_recorded_by THEN
    RAISE EXCEPTION 'Unauthorized: protected claim fields cannot be modified.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_report_updates() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.guard_claim_updates() FROM PUBLIC;

-- 4b. Ensure RLS helper functions are callable by anon (always return false when logged out)
GRANT EXECUTE ON FUNCTION public.is_ung_user() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_ung_admin() TO anon, authenticated;

-- 5. Public RLS Policies (anon + authenticated) for non-admin campus workflows
--    Note: Admin moderation, audit logs, user restrictions, announcements writes,
--    and private report/claim SELECTs remain strictly locked to public.is_ung_admin().

-- 5a. Reports (public summaries readable; anyone can submit a Pending Review report)
DROP POLICY IF EXISTS "Public view visible reports" ON public.reports;
CREATE POLICY "Public view visible reports"
  ON public.reports
  FOR SELECT
  TO anon, authenticated
  USING (
    status IN ('Pending Review', 'Active', 'Claim Submitted', 'Resolved')
    OR public.is_ung_admin()
  );

DROP POLICY IF EXISTS "Public create pending reports" ON public.reports;
CREATE POLICY "Public create pending reports"
  ON public.reports
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    status = 'Pending Review'
    AND admin_note IS NULL
    AND handover_date IS NULL
    AND reviewed_by IS NULL
    AND reviewed_by_email IS NULL
    AND reviewed_at IS NULL
    AND resolved_by IS NULL
    AND resolved_by_email IS NULL
    AND resolved_at IS NULL
  );

-- 5b. Report Private Details (INSERT allowed for matching pending report; SELECT remains admin/auth-owner only)
DROP POLICY IF EXISTS "Public insert private details for pending report" ON public.report_private_details;
CREATE POLICY "Public insert private details for pending report"
  ON public.report_private_details
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.reports r
      WHERE r.id = report_private_details.report_id
        AND r.reporter_id = report_private_details.reporter_id
        AND r.status = 'Pending Review'
    )
  );

-- 5c. Community Chat Rooms (open read/write; affiliation locked server-side to 'student' for non-profiles)
DROP POLICY IF EXISTS "Public view chat messages" ON public.chat_messages;
CREATE POLICY "Public view chat messages"
  ON public.chat_messages
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Public send chat messages" ON public.chat_messages;
CREATE POLICY "Public send chat messages"
  ON public.chat_messages
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

-- 5d. Report Comments (open read/write on visible reports; is_reporter derived server-side)
DROP POLICY IF EXISTS "Public view comments on visible reports" ON public.report_comments;
CREATE POLICY "Public view comments on visible reports"
  ON public.report_comments
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.reports r
      WHERE r.id = report_comments.report_id
        AND (
          r.status IN ('Pending Review', 'Active', 'Claim Submitted', 'Resolved')
          OR public.is_ung_admin()
        )
    )
  );

DROP POLICY IF EXISTS "Public post comments on visible reports" ON public.report_comments;
CREATE POLICY "Public post comments on visible reports"
  ON public.report_comments
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.reports r
      WHERE r.id = report_comments.report_id
        AND (
          r.status IN ('Pending Review', 'Active', 'Claim Submitted', 'Resolved')
          OR public.is_ung_admin()
        )
    )
  );

-- 5e. Direct Chat Threads & Messages (no emails stored; reporter_id/title/case_code populated server-side)
DROP POLICY IF EXISTS "Public view direct threads" ON public.direct_threads;
CREATE POLICY "Public view direct threads"
  ON public.direct_threads
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Public start direct thread on visible report" ON public.direct_threads;
CREATE POLICY "Public start direct thread on visible report"
  ON public.direct_threads
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.reports r
      WHERE r.id = direct_threads.report_id
        AND r.reporter_id <> direct_threads.participant_id
        AND r.status IN ('Pending Review', 'Active', 'Claim Submitted', 'Resolved')
    )
  );

DROP POLICY IF EXISTS "Public view direct messages" ON public.direct_messages;
CREATE POLICY "Public view direct messages"
  ON public.direct_messages
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Public send direct messages" ON public.direct_messages;
CREATE POLICY "Public send direct messages"
  ON public.direct_messages
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.direct_threads t
      WHERE t.id = direct_messages.thread_id
    )
  );

-- 5f. Official Campus Announcements (create idempotently if 0009 was not run yet)
CREATE TABLE IF NOT EXISTS public.campus_announcements (
  id text PRIMARY KEY CHECK (id ~ '^[a-zA-Z0-9_-]{3,80}$'),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 3 AND 120),
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 5 AND 600),
  severity text NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'urgent')),
  is_active boolean NOT NULL DEFAULT true,
  expires_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by_email text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_campus_announcements_active
  ON public.campus_announcements (is_active, created_at DESC);

ALTER TABLE public.campus_announcements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active campus announcements" ON public.campus_announcements;
CREATE POLICY "Public read active campus announcements"
  ON public.campus_announcements
  FOR SELECT
  TO anon, authenticated
  USING (
    public.is_ung_admin()
    OR (is_active = true AND (expires_at IS NULL OR expires_at > now()))
  );

DROP POLICY IF EXISTS "Admins manage campus announcements" ON public.campus_announcements;
CREATE POLICY "Admins manage campus announcements"
  ON public.campus_announcements
  FOR ALL
  TO authenticated
  USING (public.is_ung_admin())
  WITH CHECK (public.is_ung_admin());

-- 6. SECURITY DEFINER RPCs for Token-Protected Guest Ownership (reports & claims)
--    Guests never get blanket SELECT/UPDATE/DELETE access to claims or other users' owner_tokens.

-- 6a. Fetch own guest reports (excludes owner_token)
CREATE OR REPLACE FUNCTION public.fetch_guest_my_reports(
  p_reporter_id uuid,
  p_owner_token text
)
RETURNS TABLE (
  id text,
  case_code text,
  type text,
  status text,
  title text,
  category text,
  description text,
  location text,
  campus_area text,
  incident_date text,
  incident_time text,
  image_path text,
  admin_note text,
  handover_date text,
  reviewed_by_email text,
  reviewed_at timestamptz,
  resolved_by_email text,
  resolved_at timestamptz,
  reporter_id uuid,
  created_at timestamptz,
  updated_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    r.id,
    r.case_code,
    r.type,
    r.status,
    r.title,
    r.category,
    r.description,
    r.location,
    r.campus_area,
    r.incident_date,
    r.incident_time,
    r.image_path,
    r.admin_note,
    r.handover_date,
    r.reviewed_by_email,
    r.reviewed_at,
    r.resolved_by_email,
    r.resolved_at,
    r.reporter_id,
    r.created_at,
    r.updated_at
  FROM public.reports r
  WHERE r.reporter_id = p_reporter_id
    AND p_owner_token IS NOT NULL
    AND char_length(p_owner_token) >= 16
    AND r.owner_token = p_owner_token
  ORDER BY r.created_at DESC
  LIMIT 100;
$$;

REVOKE ALL ON FUNCTION public.fetch_guest_my_reports(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fetch_guest_my_reports(uuid, text) TO anon, authenticated;

-- 6b. Update own guest report (checks owner_token & preserves protected admin fields)
CREATE OR REPLACE FUNCTION public.update_own_guest_report(
  p_report_id text,
  p_owner_token text,
  p_title text,
  p_category text,
  p_description text,
  p_location text,
  p_campus_area text,
  p_incident_date text,
  p_incident_time text DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status text;
  v_next_status text;
BEGIN
  IF p_owner_token IS NULL OR char_length(p_owner_token) < 16 THEN
    RAISE EXCEPTION 'Unauthorized: token kepemilikan tidak valid.';
  END IF;

  SELECT status INTO v_status
  FROM public.reports
  WHERE id = p_report_id
    AND owner_token = p_owner_token;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unauthorized: laporan tidak ditemukan atau bukan milik perangkat ini.';
  END IF;

  IF v_status NOT IN ('Pending Review', 'More Information Needed', 'Active') THEN
    RAISE EXCEPTION 'Laporan dengan status "%" tidak dapat diubah lagi.', v_status;
  END IF;

  v_next_status := CASE
    WHEN v_status = 'More Information Needed' THEN 'Pending Review'
    ELSE v_status
  END;

  PERFORM set_config('app.guest_report_rpc', '1', true);

  UPDATE public.reports
  SET
    title = left(btrim(p_title), 120),
    category = p_category,
    description = left(btrim(p_description), 1000),
    location = left(btrim(p_location), 160),
    campus_area = left(btrim(p_campus_area), 80),
    incident_date = left(btrim(p_incident_date), 10),
    incident_time = CASE WHEN p_incident_time IS NULL OR btrim(p_incident_time) = '' THEN incident_time ELSE left(btrim(p_incident_time), 16) END,
    status = v_next_status
  WHERE id = p_report_id
    AND owner_token = p_owner_token;

  RETURN v_next_status;
END;
$$;

REVOKE ALL ON FUNCTION public.update_own_guest_report(text, text, text, text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_own_guest_report(text, text, text, text, text, text, text, text, text) TO anon, authenticated;

-- 6c. Delete own unresolved guest report
CREATE OR REPLACE FUNCTION public.delete_own_guest_report(
  p_report_id text,
  p_owner_token text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted integer := 0;
BEGIN
  IF p_owner_token IS NULL OR char_length(p_owner_token) < 16 THEN
    RETURN false;
  END IF;

  DELETE FROM public.reports
  WHERE id = p_report_id
    AND owner_token = p_owner_token
    AND status IN ('Pending Review', 'More Information Needed', 'Active', 'Rejected');

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_own_guest_report(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_own_guest_report(text, text) TO anon, authenticated;

-- 6d. Submit guest claim (keeps public.claims SELECT strictly private/admin-only)
CREATE OR REPLACE FUNCTION public.submit_guest_claim(
  p_id text,
  p_claim_code text,
  p_report_id text,
  p_claimant_id uuid,
  p_owner_token text,
  p_claimant_name text,
  p_claimant_email text,
  p_evidence text,
  p_last_seen_context text DEFAULT NULL
)
RETURNS TABLE (
  id text,
  claim_code text,
  report_id text,
  report_title text,
  report_type text,
  case_code text,
  claimant_id uuid,
  claimant_name text,
  claimant_email text,
  evidence text,
  last_seen_context text,
  status text,
  pickup_code text,
  pickup_code_verified_at timestamptz,
  admin_note text,
  handover_date text,
  reviewed_by_email text,
  reviewed_at timestamptz,
  handover_recorded_by_email text,
  handover_recorded_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rep record;
BEGIN
  IF p_owner_token IS NULL OR char_length(p_owner_token) < 16 THEN
    RAISE EXCEPTION 'Token kepemilikan perangkat tidak valid.';
  END IF;

  SELECT r.id, r.title, r.type, r.case_code, r.status
  INTO v_rep
  FROM public.reports r
  WHERE r.id = p_report_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Laporan tidak ditemukan.';
  END IF;

  IF v_rep.type <> 'Found' OR v_rep.status NOT IN ('Active', 'Claim Submitted') THEN
    RAISE EXCEPTION 'Hanya laporan barang ditemukan aktif yang dapat diajukan klaim.';
  END IF;

  INSERT INTO public.claims (
    id,
    claim_code,
    report_id,
    report_title,
    report_type,
    case_code,
    claimant_id,
    owner_token,
    claimant_name,
    claimant_email,
    evidence,
    last_seen_context,
    status
  ) VALUES (
    p_id,
    p_claim_code,
    v_rep.id,
    v_rep.title,
    'Found',
    v_rep.case_code,
    p_claimant_id,
    p_owner_token,
    left(btrim(coalesce(nullif(p_claimant_name, ''), 'Warga UNG')), 120),
    left(btrim(coalesce(p_claimant_email, '')), 120),
    left(btrim(p_evidence), 2000),
    NULLIF(left(btrim(coalesce(p_last_seen_context, '')), 500), ''),
    'Pending Review'
  );

  RETURN QUERY
  SELECT
    c.id,
    c.claim_code,
    c.report_id,
    c.report_title,
    c.report_type,
    c.case_code,
    c.claimant_id,
    c.claimant_name,
    c.claimant_email,
    c.evidence,
    c.last_seen_context,
    c.status,
    c.pickup_code,
    c.pickup_code_verified_at,
    c.admin_note,
    c.handover_date,
    c.reviewed_by_email,
    c.reviewed_at,
    c.handover_recorded_by_email,
    c.handover_recorded_at,
    c.created_at,
    c.updated_at
  FROM public.claims c
  WHERE c.id = p_id;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_guest_claim(text, text, text, uuid, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_guest_claim(text, text, text, uuid, text, text, text, text, text) TO anon, authenticated;

-- 6e. Fetch own guest claims (requires matching claimant_id + secret owner_token)
CREATE OR REPLACE FUNCTION public.fetch_guest_claims(
  p_claimant_id uuid,
  p_owner_token text
)
RETURNS TABLE (
  id text,
  claim_code text,
  report_id text,
  report_title text,
  report_type text,
  case_code text,
  claimant_id uuid,
  claimant_name text,
  claimant_email text,
  evidence text,
  last_seen_context text,
  status text,
  pickup_code text,
  pickup_code_verified_at timestamptz,
  admin_note text,
  handover_date text,
  reviewed_by_email text,
  reviewed_at timestamptz,
  handover_recorded_by_email text,
  handover_recorded_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    c.id,
    c.claim_code,
    c.report_id,
    c.report_title,
    c.report_type,
    c.case_code,
    c.claimant_id,
    c.claimant_name,
    c.claimant_email,
    c.evidence,
    c.last_seen_context,
    c.status,
    c.pickup_code,
    c.pickup_code_verified_at,
    c.admin_note,
    c.handover_date,
    c.reviewed_by_email,
    c.reviewed_at,
    c.handover_recorded_by_email,
    c.handover_recorded_at,
    c.created_at,
    c.updated_at
  FROM public.claims c
  WHERE c.claimant_id = p_claimant_id
    AND p_owner_token IS NOT NULL
    AND char_length(p_owner_token) >= 16
    AND c.owner_token = p_owner_token
  ORDER BY c.created_at DESC
  LIMIT 100;
$$;

REVOKE ALL ON FUNCTION public.fetch_guest_claims(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fetch_guest_claims(uuid, text) TO anon, authenticated;

-- 6f. Resubmit evidence on own guest claim
CREATE OR REPLACE FUNCTION public.resubmit_guest_claim(
  p_claim_id text,
  p_owner_token text,
  p_evidence text,
  p_last_seen_context text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated integer := 0;
BEGIN
  IF p_owner_token IS NULL OR char_length(p_owner_token) < 16 THEN
    RETURN false;
  END IF;

  PERFORM set_config('app.guest_claim_rpc', '1', true);

  UPDATE public.claims
  SET
    evidence = left(btrim(p_evidence), 2000),
    last_seen_context = NULLIF(left(btrim(coalesce(p_last_seen_context, '')), 500), ''),
    status = 'Pending Review'
  WHERE id = p_claim_id
    AND owner_token = p_owner_token
    AND status = 'More Information Needed';

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.resubmit_guest_claim(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resubmit_guest_claim(text, text, text, text) TO anon, authenticated;

-- 7. Optional Supabase Storage policies for guest photo uploads/reads (compressed WebP <= 1 MB)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'storage' AND table_name = 'objects'
  ) THEN
    DROP POLICY IF EXISTS "Public upload report and chat photos" ON storage.objects;
    CREATE POLICY "Public upload report and chat photos"
      ON storage.objects
      FOR INSERT
      TO anon, authenticated
      WITH CHECK (
        bucket_id = 'report-photos'
        AND (storage.foldername(name))[1] IN ('reports', 'chat')
        AND lower(coalesce(metadata->>'mimetype', 'image/webp')) = 'image/webp'
      );

    DROP POLICY IF EXISTS "Public read report and chat photos" ON storage.objects;
    CREATE POLICY "Public read report and chat photos"
      ON storage.objects
      FOR SELECT
      TO anon, authenticated
      USING (
        bucket_id = 'report-photos'
        AND (storage.foldername(name))[1] IN ('reports', 'chat')
      );
  END IF;
END $$;
