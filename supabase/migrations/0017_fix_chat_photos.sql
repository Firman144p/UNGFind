-- UNG Find — Migration 0017: Fix Chat Photo Columns, Storage Policies & Anti-Spam Check
-- Safe to run multiple times (idempotent) in the Supabase SQL Editor.

-- 1. Ensure image_path, reply quote columns, and read_at exist on chat_messages and direct_messages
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

-- 2. Ensure private storage bucket 'report-photos' exists (compressed WebP <= 1 MB)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('report-photos', 'report-photos', false, 1048576, ARRAY['image/webp'])
ON CONFLICT (id) DO UPDATE
SET
  public = false,
  file_size_limit = 1048576,
  allowed_mime_types = ARRAY['image/webp'];

-- 3. Ensure anon & authenticated users can upload and create signed read URLs for report & chat photos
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

-- 4. Allow sending consecutive photo messages in room chat without false duplicate-text blocking
CREATE OR REPLACE FUNCTION public.guard_chat_anti_spam()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_recent_1m integer;
  v_dup_recent integer;
BEGIN
  IF public.is_ung_admin() THEN
    RETURN NEW;
  END IF;

  IF public.is_spam_text(NEW.body) THEN
    RAISE EXCEPTION 'Pesan ditolak otomatis karena terdeteksi mengandung tautan atau kata spam.';
  END IF;

  SELECT count(*)::integer INTO v_recent_1m
  FROM public.chat_messages m
  WHERE m.sender_id = NEW.sender_id
    AND m.created_at > now() - interval '1 minute';

  IF v_recent_1m >= 10 THEN
    RAISE EXCEPTION 'Anda mengirim pesan terlalu cepat. Mohon tunggu sebentar.';
  END IF;

  IF NEW.image_path IS NULL THEN
    SELECT count(*)::integer INTO v_dup_recent
    FROM public.chat_messages m
    WHERE m.sender_id = NEW.sender_id
      AND m.image_path IS NULL
      AND lower(btrim(m.body)) = lower(btrim(NEW.body))
      AND m.created_at > now() - interval '15 seconds';

    IF v_dup_recent > 0 THEN
      RAISE EXCEPTION 'Pesan yang sama baru saja dikirim.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_chat_anti_spam() FROM PUBLIC;
