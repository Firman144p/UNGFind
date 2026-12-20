-- UNG Find — Migration 0009: Improvements Pack
-- Target: Supabase PostgreSQL
-- Includes:
--   1. Server-generated unique pickup_code & verification timestamp on claims
--   2. Chat photo attachments, reply quotes, and DM read receipts
--   3. Pinned report comments (reporter or admin)
--   4. Official campus announcements (campus_announcements)
--   5. Temporary user restrictions (user_restrictions) + write guard triggers
--   6. Auto-close stale reports RPC (auto_close_stale_reports)
--   7. Optional Supabase Storage policies for chat photos (chat/<scope>/<uid>/<file>.webp)

-- 1. Pickup Code & Verification on Claims
ALTER TABLE public.claims
  ADD COLUMN IF NOT EXISTS pickup_code text,
  ADD COLUMN IF NOT EXISTS pickup_code_verified_at timestamptz;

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
    -- Generate unique pickup code server-side when claim is approved
    IF NEW.status = 'Approved' AND OLD.pickup_code IS NULL AND NEW.pickup_code IS NULL THEN
      NEW.pickup_code := public.generate_pickup_code();
    END IF;

    -- Preserve pickup code once issued unless cleared explicitly by migration/admin reset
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

-- Backfill pickup codes for any already-approved claims missing one
UPDATE public.claims
SET pickup_code = public.generate_pickup_code()
WHERE status = 'Approved' AND pickup_code IS NULL;

-- 2. Chat Images, Reply Quotes, and Direct Message Read Receipts
ALTER TABLE public.chat_messages
  ADD COLUMN IF NOT EXISTS image_path text CHECK (image_path IS NULL OR char_length(image_path) <= 1024),
  ADD COLUMN IF NOT EXISTS reply_to_id text CHECK (reply_to_id IS NULL OR char_length(reply_to_id) <= 80),
  ADD COLUMN IF NOT EXISTS reply_to_sender text CHECK (reply_to_sender IS NULL OR char_length(reply_to_sender) <= 120),
  ADD COLUMN IF NOT EXISTS reply_to_preview text CHECK (reply_to_preview IS NULL OR char_length(reply_to_preview) <= 160);

ALTER TABLE public.direct_messages
  ADD COLUMN IF NOT EXISTS image_path text CHECK (image_path IS NULL OR char_length(image_path) <= 1024),
  ADD COLUMN IF NOT EXISTS reply_to_id text CHECK (reply_to_id IS NULL OR char_length(reply_to_id) <= 80),
  ADD COLUMN IF NOT EXISTS reply_to_sender text CHECK (reply_to_sender IS NULL OR char_length(reply_to_sender) <= 120),
  ADD COLUMN IF NOT EXISTS reply_to_preview text CHECK (reply_to_preview IS NULL OR char_length(reply_to_preview) <= 160),
  ADD COLUMN IF NOT EXISTS read_at timestamptz;

CREATE OR REPLACE FUNCTION public.guard_direct_message_updates()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.thread_id IS DISTINCT FROM OLD.thread_id
     OR NEW.sender_id IS DISTINCT FROM OLD.sender_id
     OR NEW.sender_name IS DISTINCT FROM OLD.sender_name
     OR NEW.body IS DISTINCT FROM OLD.body
     OR NEW.image_path IS DISTINCT FROM OLD.image_path
     OR NEW.reply_to_id IS DISTINCT FROM OLD.reply_to_id
     OR NEW.reply_to_sender IS DISTINCT FROM OLD.reply_to_sender
     OR NEW.reply_to_preview IS DISTINCT FROM OLD.reply_to_preview
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Hanya status sudah dibaca yang dapat diperbarui pada pesan langsung.';
  END IF;

  IF OLD.sender_id = auth.uid() AND NOT public.is_ung_admin() THEN
    RAISE EXCEPTION 'Pengirim tidak dapat menandai pesannya sendiri sebagai telah dibaca.';
  END IF;

  IF OLD.read_at IS NOT NULL THEN
    NEW.read_at := OLD.read_at;
  ELSIF NEW.read_at IS NOT NULL THEN
    NEW.read_at := now();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_direct_message_updates ON public.direct_messages;
CREATE TRIGGER trg_guard_direct_message_updates
  BEFORE UPDATE ON public.direct_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_direct_message_updates();

DROP POLICY IF EXISTS "Thread recipient can mark direct messages read" ON public.direct_messages;
CREATE POLICY "Thread recipient can mark direct messages read"
  ON public.direct_messages
  FOR UPDATE
  TO authenticated
  USING (
    public.is_ung_user()
    AND sender_id <> auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.direct_threads t
      WHERE t.id = thread_id
        AND (
          t.participant_id = auth.uid()
          OR t.reporter_id = auth.uid()
        )
    )
  )
  WITH CHECK (
    public.is_ung_user()
    AND sender_id <> auth.uid()
  );

-- 3. Pinned Comments on Reports (reporter or admin)
ALTER TABLE public.report_comments
  ADD COLUMN IF NOT EXISTS is_pinned boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.guard_report_comment_updates()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.report_id IS DISTINCT FROM OLD.report_id
     OR NEW.author_id IS DISTINCT FROM OLD.author_id
     OR NEW.author_name IS DISTINCT FROM OLD.author_name
     OR NEW.is_reporter IS DISTINCT FROM OLD.is_reporter
     OR NEW.body IS DISTINCT FROM OLD.body
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Hanya status sematan komentar yang dapat diubah.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_report_comment_updates ON public.report_comments;
CREATE TRIGGER trg_guard_report_comment_updates
  BEFORE UPDATE ON public.report_comments
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_report_comment_updates();

DROP POLICY IF EXISTS "Reporter or admin can pin report comments" ON public.report_comments;
CREATE POLICY "Reporter or admin can pin report comments"
  ON public.report_comments
  FOR UPDATE
  TO authenticated
  USING (
    public.is_ung_user()
    AND (
      public.is_ung_admin()
      OR EXISTS (
        SELECT 1
        FROM public.reports r
        WHERE r.id = report_id
          AND r.reporter_id = auth.uid()
      )
    )
  )
  WITH CHECK (
    public.is_ung_user()
    AND (
      public.is_ung_admin()
      OR EXISTS (
        SELECT 1
        FROM public.reports r
        WHERE r.id = report_id
          AND r.reporter_id = auth.uid()
      )
    )
  );

-- 4. Official Campus Announcements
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

DROP POLICY IF EXISTS "UNG users read active campus announcements" ON public.campus_announcements;
CREATE POLICY "UNG users read active campus announcements"
  ON public.campus_announcements
  FOR SELECT
  TO authenticated
  USING (
    public.is_ung_user()
    AND (
      public.is_ung_admin()
      OR (is_active = true AND (expires_at IS NULL OR expires_at > now()))
    )
  );

DROP POLICY IF EXISTS "Admins manage campus announcements" ON public.campus_announcements;
CREATE POLICY "Admins manage campus announcements"
  ON public.campus_announcements
  FOR ALL
  TO authenticated
  USING (public.is_ung_admin())
  WITH CHECK (public.is_ung_admin());

-- 5. Temporary User Restrictions (moderation blocking)
CREATE TABLE IF NOT EXISTS public.user_restrictions (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (char_length(trim(reason)) BETWEEN 3 AND 400),
  blocked_until timestamptz NOT NULL,
  blocked_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  blocked_by_email text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_restrictions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own restriction and admins read all" ON public.user_restrictions;
CREATE POLICY "Users read own restriction and admins read all"
  ON public.user_restrictions
  FOR SELECT
  TO authenticated
  USING (
    public.is_ung_user()
    AND (user_id = auth.uid() OR public.is_ung_admin())
  );

DROP POLICY IF EXISTS "Admins manage user restrictions" ON public.user_restrictions;
CREATE POLICY "Admins manage user restrictions"
  ON public.user_restrictions
  FOR ALL
  TO authenticated
  USING (public.is_ung_admin())
  WITH CHECK (public.is_ung_admin());

CREATE OR REPLACE FUNCTION public.is_user_blocked(uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_restrictions r
    WHERE r.user_id = uid
      AND r.blocked_until > now()
  );
$$;

REVOKE ALL ON FUNCTION public.is_user_blocked(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_user_blocked(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.enforce_not_restricted()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_until timestamptz;
  v_reason text;
BEGIN
  IF auth.uid() IS NULL OR public.is_ung_admin() THEN
    RETURN NEW;
  END IF;

  SELECT r.blocked_until, r.reason
  INTO v_until, v_reason
  FROM public.user_restrictions r
  WHERE r.user_id = auth.uid()
    AND r.blocked_until > now();

  IF FOUND THEN
    RAISE EXCEPTION 'Akun Anda sedang dibatasi sementara hingga %. Alasan: %',
      to_char(v_until AT TIME ZONE 'Asia/Makassar', 'DD/MM/YYYY HH24:MI'),
      v_reason;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_block_restricted_reports ON public.reports;
CREATE TRIGGER trg_block_restricted_reports
  BEFORE INSERT ON public.reports
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_not_restricted();

DROP TRIGGER IF EXISTS trg_block_restricted_claims ON public.claims;
CREATE TRIGGER trg_block_restricted_claims
  BEFORE INSERT ON public.claims
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_not_restricted();

DROP TRIGGER IF EXISTS trg_block_restricted_chat_messages ON public.chat_messages;
CREATE TRIGGER trg_block_restricted_chat_messages
  BEFORE INSERT ON public.chat_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_not_restricted();

DROP TRIGGER IF EXISTS trg_block_restricted_report_comments ON public.report_comments;
CREATE TRIGGER trg_block_restricted_report_comments
  BEFORE INSERT ON public.report_comments
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_not_restricted();

DROP TRIGGER IF EXISTS trg_block_restricted_direct_threads ON public.direct_threads;
CREATE TRIGGER trg_block_restricted_direct_threads
  BEFORE INSERT ON public.direct_threads
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_not_restricted();

DROP TRIGGER IF EXISTS trg_block_restricted_direct_messages ON public.direct_messages;
CREATE TRIGGER trg_block_restricted_direct_messages
  BEFORE INSERT ON public.direct_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_not_restricted();

-- 6. Extend audit log action types & add Auto-Close Stale Reports RPC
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

CREATE OR REPLACE FUNCTION public.auto_close_stale_reports(days_threshold integer DEFAULT 60)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_days integer := GREATEST(7, LEAST(365, COALESCE(days_threshold, 60)));
  v_actor_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_closed_count integer := 0;
BEGIN
  IF NOT public.is_ung_admin() THEN
    RAISE EXCEPTION 'Unauthorized: hanya administrator yang dapat menutup laporan lama otomatis.';
  END IF;

  WITH closed AS (
    UPDATE public.reports
    SET
      status = 'Resolved',
      admin_note = 'Ditutup otomatis oleh sistem karena tidak ada pembaruan lebih dari ' || v_days || ' hari.',
      reviewed_by = auth.uid(),
      reviewed_by_email = v_actor_email,
      reviewed_at = now(),
      resolved_by = auth.uid(),
      resolved_by_email = v_actor_email,
      resolved_at = now(),
      updated_at = now()
    WHERE status IN ('Pending Review', 'More Information Needed', 'Active')
      AND updated_at < (now() - make_interval(days => v_days))
    RETURNING id
  )
  SELECT count(*)::integer INTO v_closed_count FROM closed;

  IF v_closed_count > 0 THEN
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
      v_actor_email,
      'AUTO_CLOSE_STALE_REPORTS',
      'report',
      'batch-' || v_days || 'd',
      'Active',
      'Resolved',
      v_closed_count || ' laporan lama (> ' || v_days || ' hari) ditutup otomatis oleh administrator.'
    );
  END IF;

  RETURN v_closed_count;
END;
$$;

REVOKE ALL ON FUNCTION public.auto_close_stale_reports(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.auto_close_stale_reports(integer) TO authenticated;

-- 7. Optional Supabase Storage policies for chat photos
-- Path pattern: chat/<scope>/<auth user id>/<file>.webp
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'storage' AND table_name = 'objects'
  ) THEN
    DROP POLICY IF EXISTS "Verified UNG users upload own chat photos" ON storage.objects;
    CREATE POLICY "Verified UNG users upload own chat photos"
      ON storage.objects
      FOR INSERT
      TO authenticated
      WITH CHECK (
        bucket_id = 'report-photos'
        AND public.is_ung_user()
        AND NOT public.is_user_blocked(auth.uid())
        AND (storage.foldername(name))[1] = 'chat'
        AND (storage.foldername(name))[3] = auth.uid()::text
      );

    DROP POLICY IF EXISTS "UNG users read chat photos they can access" ON storage.objects;
    CREATE POLICY "UNG users read chat photos they can access"
      ON storage.objects
      FOR SELECT
      TO authenticated
      USING (
        bucket_id = 'report-photos'
        AND public.is_ung_user()
        AND (storage.foldername(name))[1] = 'chat'
        AND (
          (storage.foldername(name))[2] IN ('umum', 'barang-hilang', 'barang-temuan')
          OR (storage.foldername(name))[3] = auth.uid()::text
          OR public.is_ung_admin()
          OR EXISTS (
            SELECT 1
            FROM public.direct_threads t
            WHERE t.id = (storage.foldername(name))[2]
              AND (t.participant_id = auth.uid() OR t.reporter_id = auth.uid())
          )
        )
      );

    DROP POLICY IF EXISTS "Owner or admin can delete chat photos" ON storage.objects;
    CREATE POLICY "Owner or admin can delete chat photos"
      ON storage.objects
      FOR DELETE
      TO authenticated
      USING (
        bucket_id = 'report-photos'
        AND public.is_ung_user()
        AND (storage.foldername(name))[1] = 'chat'
        AND (
          (storage.foldername(name))[3] = auth.uid()::text
          OR public.is_ung_admin()
        )
      );
  END IF;
END $$;

-- 8. Enable Supabase Realtime for announcements
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.campus_announcements;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
