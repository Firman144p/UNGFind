-- UNG Find — Migration: Real-time Community Chat Rooms, Direct Owner/Reporter Chat & Report Comments
-- Target: Supabase PostgreSQL
-- Enforces strict @mahasiswa.ung.ac.id access via public.is_ung_user().

-- 1. Community Chat Room Messages
CREATE TABLE IF NOT EXISTS public.chat_messages (
  id text PRIMARY KEY CHECK (id ~ '^[a-zA-Z0-9_-]{3,80}$'),
  room_id text NOT NULL CHECK (room_id IN ('umum', 'barang-hilang', 'barang-temuan')),
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_name text NOT NULL CHECK (char_length(trim(sender_name)) BETWEEN 1 AND 120),
  sender_affiliation text NOT NULL DEFAULT 'student' CHECK (sender_affiliation IN ('student', 'lecturer', 'staff')),
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 600),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_room_created
  ON public.chat_messages (room_id, created_at DESC);

ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Verified students can view chat messages" ON public.chat_messages;
CREATE POLICY "Verified students can view chat messages"
  ON public.chat_messages
  FOR SELECT
  TO authenticated
  USING (public.is_ung_user());

DROP POLICY IF EXISTS "Verified students can send own chat messages" ON public.chat_messages;
CREATE POLICY "Verified students can send own chat messages"
  ON public.chat_messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_ung_user()
    AND sender_id = auth.uid()
  );

DROP POLICY IF EXISTS "Sender or admin can delete chat messages" ON public.chat_messages;
CREATE POLICY "Sender or admin can delete chat messages"
  ON public.chat_messages
  FOR DELETE
  TO authenticated
  USING (
    public.is_ung_user()
    AND (sender_id = auth.uid() OR public.is_ung_admin())
  );

-- 2. Report Comments (public-safe discussion on published/visible reports; no emails exposed)
CREATE TABLE IF NOT EXISTS public.report_comments (
  id text PRIMARY KEY CHECK (id ~ '^[a-zA-Z0-9_-]{3,80}$'),
  report_id text NOT NULL REFERENCES public.reports(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_name text NOT NULL CHECK (char_length(trim(author_name)) BETWEEN 1 AND 120),
  is_reporter boolean NOT NULL DEFAULT false,
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 600),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_report_comments_report_created
  ON public.report_comments (report_id, created_at ASC);

ALTER TABLE public.report_comments ENABLE ROW LEVEL SECURITY;

-- Set is_reporter server-side so clients cannot spoof reporter badge
CREATE OR REPLACE FUNCTION public.set_comment_reporter_flag()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reporter_id uuid;
BEGIN
  SELECT r.reporter_id INTO v_reporter_id
  FROM public.reports r
  WHERE r.id = NEW.report_id;

  IF v_reporter_id IS NULL THEN
    RAISE EXCEPTION 'Laporan tidak ditemukan.';
  END IF;

  NEW.is_reporter := (NEW.author_id = v_reporter_id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_set_comment_reporter_flag ON public.report_comments;
CREATE TRIGGER trg_set_comment_reporter_flag
  BEFORE INSERT ON public.report_comments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_comment_reporter_flag();

DROP POLICY IF EXISTS "Verified students can view comments on visible reports" ON public.report_comments;
CREATE POLICY "Verified students can view comments on visible reports"
  ON public.report_comments
  FOR SELECT
  TO authenticated
  USING (
    public.is_ung_user()
    AND EXISTS (
      SELECT 1
      FROM public.reports r
      WHERE r.id = report_id
        AND (
          r.status IN ('Pending Review', 'Active', 'Claim Submitted', 'Resolved')
          OR r.reporter_id = auth.uid()
          OR public.is_ung_admin()
        )
    )
  );

DROP POLICY IF EXISTS "Verified students can post comments on visible reports" ON public.report_comments;
CREATE POLICY "Verified students can post comments on visible reports"
  ON public.report_comments
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_ung_user()
    AND author_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.reports r
      WHERE r.id = report_id
        AND (
          r.status IN ('Pending Review', 'Active', 'Claim Submitted', 'Resolved')
          OR r.reporter_id = auth.uid()
          OR public.is_ung_admin()
        )
    )
  );

DROP POLICY IF EXISTS "Author or admin can delete report comments" ON public.report_comments;
CREATE POLICY "Author or admin can delete report comments"
  ON public.report_comments
  FOR DELETE
  TO authenticated
  USING (
    public.is_ung_user()
    AND (author_id = auth.uid() OR public.is_ung_admin())
  );

-- 3. Direct Chat Threads (private 1-to-1 chat between a student and the report owner/reporter)
CREATE TABLE IF NOT EXISTS public.direct_threads (
  id text PRIMARY KEY CHECK (id ~ '^[a-zA-Z0-9_-]{3,80}$'),
  report_id text NOT NULL REFERENCES public.reports(id) ON DELETE CASCADE,
  report_title text NOT NULL CHECK (char_length(trim(report_title)) BETWEEN 1 AND 120),
  case_code text NOT NULL CHECK (case_code ~ '^[A-Z0-9-]{4,32}$'),
  reporter_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  participant_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  participant_name text NOT NULL CHECK (char_length(trim(participant_name)) BETWEEN 1 AND 120),
  last_message_preview text NOT NULL DEFAULT '' CHECK (char_length(last_message_preview) <= 160),
  last_message_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (report_id, participant_id),
  CHECK (participant_id <> reporter_id)
);

CREATE INDEX IF NOT EXISTS idx_direct_threads_participant
  ON public.direct_threads (participant_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_direct_threads_reporter
  ON public.direct_threads (reporter_id, last_message_at DESC);

ALTER TABLE public.direct_threads ENABLE ROW LEVEL SECURITY;

-- Populate reporter_id, report_title, and case_code server-side from public.reports
CREATE OR REPLACE FUNCTION public.populate_direct_thread_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rep record;
BEGIN
  SELECT id, title, case_code, reporter_id, status
  INTO v_rep
  FROM public.reports
  WHERE id = NEW.report_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Laporan tidak ditemukan.';
  END IF;

  IF v_rep.status = 'Rejected' THEN
    RAISE EXCEPTION 'Tidak dapat memulai chat untuk laporan yang ditolak.';
  END IF;

  IF v_rep.reporter_id = NEW.participant_id THEN
    RAISE EXCEPTION 'Anda tidak dapat memulai chat dengan laporan Anda sendiri.';
  END IF;

  NEW.reporter_id := v_rep.reporter_id;
  NEW.report_title := v_rep.title;
  NEW.case_code := v_rep.case_code;
  NEW.last_message_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_populate_direct_thread_fields ON public.direct_threads;
CREATE TRIGGER trg_populate_direct_thread_fields
  BEFORE INSERT ON public.direct_threads
  FOR EACH ROW
  EXECUTE FUNCTION public.populate_direct_thread_fields();

DROP POLICY IF EXISTS "Participants and admins can view direct threads" ON public.direct_threads;
CREATE POLICY "Participants and admins can view direct threads"
  ON public.direct_threads
  FOR SELECT
  TO authenticated
  USING (
    public.is_ung_user()
    AND (
      participant_id = auth.uid()
      OR reporter_id = auth.uid()
      OR public.is_ung_admin()
    )
  );

DROP POLICY IF EXISTS "Verified students can start direct thread on visible report" ON public.direct_threads;
CREATE POLICY "Verified students can start direct thread on visible report"
  ON public.direct_threads
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_ung_user()
    AND participant_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.reports r
      WHERE r.id = report_id
        AND r.reporter_id <> auth.uid()
        AND r.status IN ('Pending Review', 'Active', 'Claim Submitted', 'Resolved')
    )
  );

-- 4. Direct Messages inside a Direct Chat Thread
CREATE TABLE IF NOT EXISTS public.direct_messages (
  id text PRIMARY KEY CHECK (id ~ '^[a-zA-Z0-9_-]{3,80}$'),
  thread_id text NOT NULL REFERENCES public.direct_threads(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_name text NOT NULL CHECK (char_length(trim(sender_name)) BETWEEN 1 AND 120),
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 800),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_direct_messages_thread_created
  ON public.direct_messages (thread_id, created_at ASC);

ALTER TABLE public.direct_messages ENABLE ROW LEVEL SECURITY;

-- Update thread preview and timestamp whenever a direct message is sent
CREATE OR REPLACE FUNCTION public.touch_direct_thread_on_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.direct_threads
  SET
    last_message_preview = left(btrim(NEW.body), 140),
    last_message_at = NEW.created_at
  WHERE id = NEW.thread_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_touch_direct_thread_on_message ON public.direct_messages;
CREATE TRIGGER trg_touch_direct_thread_on_message
  AFTER INSERT ON public.direct_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_direct_thread_on_message();

DROP POLICY IF EXISTS "Thread participants and admins can view direct messages" ON public.direct_messages;
CREATE POLICY "Thread participants and admins can view direct messages"
  ON public.direct_messages
  FOR SELECT
  TO authenticated
  USING (
    public.is_ung_user()
    AND EXISTS (
      SELECT 1
      FROM public.direct_threads t
      WHERE t.id = thread_id
        AND (
          t.participant_id = auth.uid()
          OR t.reporter_id = auth.uid()
          OR public.is_ung_admin()
        )
    )
  );

DROP POLICY IF EXISTS "Thread participants can send direct messages" ON public.direct_messages;
CREATE POLICY "Thread participants can send direct messages"
  ON public.direct_messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_ung_user()
    AND sender_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.direct_threads t
      WHERE t.id = thread_id
        AND (
          t.participant_id = auth.uid()
          OR t.reporter_id = auth.uid()
          OR public.is_ung_admin()
        )
    )
  );

DROP POLICY IF EXISTS "Sender or admin can delete direct messages" ON public.direct_messages;
CREATE POLICY "Sender or admin can delete direct messages"
  ON public.direct_messages
  FOR DELETE
  TO authenticated
  USING (
    public.is_ung_user()
    AND (sender_id = auth.uid() OR public.is_ung_admin())
  );

-- 5. Enable Supabase Realtime publication safely for chat & comments
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.report_comments;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.direct_threads;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.direct_messages;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
