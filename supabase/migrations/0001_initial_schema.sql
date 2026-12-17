-- UNG Find — Initial PostgreSQL Schema, Constraints, Indexes, Triggers & RLS Policies
-- Target: Supabase PostgreSQL

-- 1. Explicitly Authorized Administrators Table
-- Users cannot write to this table; admins are granted via Supabase Dashboard / SQL Editor or service role.
CREATE TABLE IF NOT EXISTS public.admin_accounts (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  granted_by text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_accounts ENABLE ROW LEVEL SECURITY;

-- 2. UNG Domain & Admin Helper Functions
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
        domain ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'
        AND (domain = 'ung.ac.id' OR right(domain, 10) = '.ung.ac.id')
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
      EXISTS (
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

DROP POLICY IF EXISTS "Admins can check own admin status" ON public.admin_accounts;
CREATE POLICY "Admins can check own admin status"
  ON public.admin_accounts
  FOR SELECT
  TO authenticated
  USING (public.is_ung_user() AND user_id = auth.uid());

-- 3. User Profiles Table (students, lecturers, staff)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE CHECK (public.is_ung_email(email)),
  display_name text NOT NULL CHECK (char_length(trim(display_name)) BETWEEN 1 AND 120),
  affiliation text NOT NULL DEFAULT 'student' CHECK (affiliation IN ('student', 'lecturer', 'staff')),
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles (email);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Enforce that non-admin users cannot escalate their own role or tamper with immutable fields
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
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NOT public.is_ung_admin() THEN
      IF NEW.role IS DISTINCT FROM OLD.role THEN
        RAISE EXCEPTION 'Unauthorized: role cannot be modified by user.';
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

DROP TRIGGER IF EXISTS trg_protect_profile_fields ON public.profiles;
CREATE TRIGGER trg_protect_profile_fields
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_fields();

DROP POLICY IF EXISTS "Users can view own profile or admins view all" ON public.profiles;
CREATE POLICY "Users can view own profile or admins view all"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    public.is_ung_user()
    AND (id = auth.uid() OR public.is_ung_admin())
  );

DROP POLICY IF EXISTS "Verified UNG user can create own member profile" ON public.profiles;
CREATE POLICY "Verified UNG user can create own member profile"
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_ung_user()
    AND id = auth.uid()
    AND lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    AND role = 'member'
  );

DROP POLICY IF EXISTS "Users can update own affiliation and display name" ON public.profiles;
CREATE POLICY "Users can update own affiliation and display name"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (public.is_ung_user() AND id = auth.uid())
  WITH CHECK (
    public.is_ung_user()
    AND id = auth.uid()
    AND (role = 'member' OR public.is_ung_admin())
  );

-- 4. Public-Safe Reports Table (no reporter email, phone number, or private identifying notes)
CREATE TABLE IF NOT EXISTS public.reports (
  id text PRIMARY KEY CHECK (id ~ '^[a-zA-Z0-9_-]{3,80}$'),
  case_code text NOT NULL UNIQUE CHECK (case_code ~ '^[A-Z0-9-]{4,32}$'),
  type text NOT NULL CHECK (type IN ('Lost', 'Found')),
  status text NOT NULL DEFAULT 'Pending Review' CHECK (
    status IN ('Pending Review', 'More Information Needed', 'Active', 'Claim Submitted', 'Resolved', 'Rejected')
  ),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 120),
  category text NOT NULL CHECK (
    category IN ('Bags', 'Electronics', 'Drinkware', 'ID & Cards', 'Keys', 'Other')
  ),
  description text NOT NULL CHECK (char_length(trim(description)) BETWEEN 5 AND 1000),
  location text NOT NULL CHECK (char_length(trim(location)) BETWEEN 2 AND 160),
  campus_area text NOT NULL CHECK (char_length(trim(campus_area)) BETWEEN 2 AND 80),
  incident_date text NOT NULL CHECK (incident_date ~ '^\d{4}-\d{2}-\d{2}$'),
  incident_time text CHECK (incident_time IS NULL OR char_length(incident_time) <= 16),
  image_path text CHECK (image_path IS NULL OR char_length(image_path) <= 1024),
  admin_note text CHECK (admin_note IS NULL OR char_length(admin_note) <= 1000),
  handover_date text CHECK (handover_date IS NULL OR handover_date ~ '^\d{4}-\d{2}-\d{2}$'),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_by_email text,
  reviewed_at timestamptz,
  resolved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  resolved_by_email text,
  resolved_at timestamptz,
  reporter_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reports_status_created ON public.reports (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_reporter_created ON public.reports (reporter_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_type_category ON public.reports (type, category);
CREATE INDEX IF NOT EXISTS idx_reports_incident_date ON public.reports (incident_date DESC);

ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

-- 5. Private Report Verification Details & Reporter Contact Metadata
CREATE TABLE IF NOT EXISTS public.report_private_details (
  report_id text PRIMARY KEY REFERENCES public.reports(id) ON DELETE CASCADE,
  reporter_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reporter_name text NOT NULL CHECK (char_length(trim(reporter_name)) BETWEEN 1 AND 120),
  reporter_email text NOT NULL CHECK (public.is_ung_email(reporter_email)),
  private_notes text NOT NULL DEFAULT '' CHECK (char_length(private_notes) <= 1500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_report_private_reporter ON public.report_private_details (reporter_id);

ALTER TABLE public.report_private_details ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Reporter and admins can view private report details" ON public.report_private_details;
CREATE POLICY "Reporter and admins can view private report details"
  ON public.report_private_details
  FOR SELECT
  TO authenticated
  USING (
    public.is_ung_user()
    AND (reporter_id = auth.uid() OR public.is_ung_admin())
  );

DROP POLICY IF EXISTS "Reporter can insert own private report details" ON public.report_private_details;
CREATE POLICY "Reporter can insert own private report details"
  ON public.report_private_details
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_ung_user()
    AND reporter_id = auth.uid()
    AND lower(reporter_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    AND EXISTS (
      SELECT 1
      FROM public.reports r
      WHERE r.id = report_id
        AND r.reporter_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Reporter can update own private notes while under review" ON public.report_private_details;
CREATE POLICY "Reporter can update own private notes while under review"
  ON public.report_private_details
  FOR UPDATE
  TO authenticated
  USING (
    public.is_ung_user()
    AND reporter_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.reports r
      WHERE r.id = report_id
        AND r.reporter_id = auth.uid()
        AND r.status IN ('Pending Review', 'More Information Needed')
    )
  )
  WITH CHECK (
    public.is_ung_user()
    AND reporter_id = auth.uid()
  );

-- 6. Private Ownership Claims Table (Found items only)
CREATE TABLE IF NOT EXISTS public.claims (
  id text PRIMARY KEY CHECK (id ~ '^[a-zA-Z0-9_-]{3,80}$'),
  claim_code text NOT NULL UNIQUE CHECK (claim_code ~ '^[A-Z0-9-]{4,32}$'),
  report_id text NOT NULL REFERENCES public.reports(id) ON DELETE CASCADE,
  report_title text NOT NULL CHECK (char_length(trim(report_title)) BETWEEN 2 AND 120),
  report_type text NOT NULL DEFAULT 'Found' CHECK (report_type = 'Found'),
  case_code text NOT NULL CHECK (case_code ~ '^[A-Z0-9-]{4,32}$'),
  claimant_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  claimant_name text NOT NULL CHECK (char_length(trim(claimant_name)) BETWEEN 1 AND 120),
  claimant_email text NOT NULL CHECK (public.is_ung_email(claimant_email)),
  evidence text NOT NULL CHECK (char_length(trim(evidence)) BETWEEN 5 AND 2000),
  last_seen_context text CHECK (last_seen_context IS NULL OR char_length(last_seen_context) <= 500),
  status text NOT NULL DEFAULT 'Pending Review' CHECK (
    status IN ('Pending Review', 'More Information Needed', 'Approved', 'Rejected', 'Completed')
  ),
  admin_note text CHECK (admin_note IS NULL OR char_length(admin_note) <= 1000),
  handover_date text CHECK (handover_date IS NULL OR handover_date ~ '^\d{4}-\d{2}-\d{2}$'),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_by_email text,
  reviewed_at timestamptz,
  handover_recorded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  handover_recorded_by_email text,
  handover_recorded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_claims_claimant_created ON public.claims (claimant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_claims_report_id ON public.claims (report_id);
CREATE INDEX IF NOT EXISTS idx_claims_status_created ON public.claims (status, created_at DESC);

ALTER TABLE public.claims ENABLE ROW LEVEL SECURITY;

-- 7. Immutable Administrator Action Audit Log
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id bigserial PRIMARY KEY,
  actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  actor_email text NOT NULL,
  action_type text NOT NULL CHECK (
    action_type IN ('REPORT_MODERATED', 'CLAIM_MODERATED', 'HANDOVER_RECORDED')
  ),
  target_type text NOT NULL CHECK (target_type IN ('report', 'claim')),
  target_id text NOT NULL,
  previous_status text,
  new_status text NOT NULL,
  note text,
  handover_date text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON public.admin_audit_logs (created_at DESC);

ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can view moderation audit logs" ON public.admin_audit_logs;
CREATE POLICY "Admins can view moderation audit logs"
  ON public.admin_audit_logs
  FOR SELECT
  TO authenticated
  USING (public.is_ung_admin());

-- 8. Triggers for Timestamp Integrity, Protected Field Guards, and Admin Audit Trail
CREATE OR REPLACE FUNCTION public.guard_report_updates()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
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

  -- Non-admin reporter updates: restrict protected admin & status fields
  IF OLD.reporter_id IS DISTINCT FROM auth.uid() THEN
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

DROP TRIGGER IF EXISTS trg_guard_report_updates ON public.reports;
CREATE TRIGGER trg_guard_report_updates
  BEFORE UPDATE ON public.reports
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_report_updates();

CREATE OR REPLACE FUNCTION public.guard_claim_updates()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
BEGIN
  NEW.updated_at := now();

  IF public.is_ung_admin() THEN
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

  -- Non-admin claimant updates: allowed only to resubmit additional evidence when requested
  IF OLD.claimant_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Unauthorized: only the claimant or an administrator can update this claim.';
  END IF;

  IF OLD.status <> 'More Information Needed' OR NEW.status <> 'Pending Review' THEN
    RAISE EXCEPTION 'Unauthorized: claims can only be updated when additional information is requested.';
  END IF;

  IF NEW.claimant_id IS DISTINCT FROM OLD.claimant_id
     OR NEW.report_id IS DISTINCT FROM OLD.report_id
     OR NEW.claim_code IS DISTINCT FROM OLD.claim_code
     OR NEW.admin_note IS DISTINCT FROM OLD.admin_note
     OR NEW.handover_date IS DISTINCT FROM OLD.handover_date
     OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
     OR NEW.handover_recorded_by IS DISTINCT FROM OLD.handover_recorded_by THEN
    RAISE EXCEPTION 'Unauthorized: protected claim fields cannot be modified.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_claim_updates ON public.claims;
CREATE TRIGGER trg_guard_claim_updates
  BEFORE UPDATE ON public.claims
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_claim_updates();

-- 9. RLS Policies for Reports
DROP POLICY IF EXISTS "UNG users view published reports, own reports, or admins view all" ON public.reports;
CREATE POLICY "UNG users view published reports, own reports, or admins view all"
  ON public.reports
  FOR SELECT
  TO authenticated
  USING (
    public.is_ung_user()
    AND (
      status IN ('Active', 'Claim Submitted', 'Resolved')
      OR reporter_id = auth.uid()
      OR public.is_ung_admin()
    )
  );

DROP POLICY IF EXISTS "Verified UNG users create pending reports" ON public.reports;
CREATE POLICY "Verified UNG users create pending reports"
  ON public.reports
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_ung_user()
    AND reporter_id = auth.uid()
    AND status = 'Pending Review'
    AND handover_date IS NULL
    AND reviewed_by IS NULL
    AND resolved_by IS NULL
  );

DROP POLICY IF EXISTS "Reporter or admin can update eligible reports" ON public.reports;
CREATE POLICY "Reporter or admin can update eligible reports"
  ON public.reports
  FOR UPDATE
  TO authenticated
  USING (
    public.is_ung_user()
    AND (
      (reporter_id = auth.uid() AND status IN ('Pending Review', 'More Information Needed', 'Active'))
      OR public.is_ung_admin()
    )
  )
  WITH CHECK (
    public.is_ung_user()
    AND (reporter_id = auth.uid() OR public.is_ung_admin())
  );

-- 10. RLS Policies for Claims
DROP POLICY IF EXISTS "Claimants and admins can view claims" ON public.claims;
CREATE POLICY "Claimants and admins can view claims"
  ON public.claims
  FOR SELECT
  TO authenticated
  USING (
    public.is_ung_user()
    AND (claimant_id = auth.uid() OR public.is_ung_admin())
  );

DROP POLICY IF EXISTS "Verified UNG users submit claims on eligible found reports" ON public.claims;
CREATE POLICY "Verified UNG users submit claims on eligible found reports"
  ON public.claims
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_ung_user()
    AND claimant_id = auth.uid()
    AND lower(claimant_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    AND status = 'Pending Review'
    AND report_type = 'Found'
    AND handover_date IS NULL
    AND reviewed_by IS NULL
    AND handover_recorded_by IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.reports r
      WHERE r.id = report_id
        AND r.type = 'Found'
        AND r.status IN ('Active', 'Claim Submitted')
    )
  );

DROP POLICY IF EXISTS "Claimant resubmit or admin moderate claims" ON public.claims;
CREATE POLICY "Claimant resubmit or admin moderate claims"
  ON public.claims
  FOR UPDATE
  TO authenticated
  USING (
    public.is_ung_user()
    AND (
      (claimant_id = auth.uid() AND status = 'More Information Needed')
      OR public.is_ung_admin()
    )
  )
  WITH CHECK (
    public.is_ung_user()
    AND (claimant_id = auth.uid() OR public.is_ung_admin())
  );
