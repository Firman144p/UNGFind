-- UNG Find — Migration 0014: Server-Side Anti-Spam & Anti-Bot Protection
-- Safe to run multiple times (idempotent) in the Supabase SQL Editor.
-- Enforces rate limiting, duplicate suppression, and spam/link filtering directly
-- inside PostgreSQL triggers so bots calling the REST API directly are blocked too.
-- Administrators (public.is_ung_admin()) are exempt from rate limits.

-- 1. Helper: Detect obvious spam, repeated gibberish, gambling promos, and suspicious links
CREATE OR REPLACE FUNCTION public.is_spam_text(input_text text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT
    input_text IS NOT NULL
    AND btrim(input_text) <> ''
    AND (
      input_text ~* '(.)\1{9,}'
      OR input_text ~* '\m(slot\s*gacor|judi\s*online|judol|maxwin|rtp\s*live|situs\s*slot|togel|scatter\s*hitam|pinjol|deposit\s*pulsa|bo\s*terpercaya|zeus\s*slot|pragmatic\s*play)\M'
      OR input_text ~* '(https?://|www\.|bit\.ly/|tinyurl\.com/|t\.me/)'
    );
$$;

REVOKE ALL ON FUNCTION public.is_spam_text(text) FROM PUBLIC;

-- 2. Anti-spam guard for public.reports
CREATE OR REPLACE FUNCTION public.guard_report_anti_spam()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_recent_10m integer;
  v_recent_24h integer;
  v_global_5m integer;
  v_duplicate_count integer;
BEGIN
  IF public.is_ung_admin() THEN
    RETURN NEW;
  END IF;

  IF public.is_spam_text(NEW.title)
     OR public.is_spam_text(NEW.description)
     OR public.is_spam_text(NEW.location) THEN
    RAISE EXCEPTION 'Laporan ditolak otomatis karena terdeteksi mengandung tautan atau kata spam.';
  END IF;

  IF char_length(regexp_replace(btrim(NEW.title), '[^a-zA-Z0-9]', '', 'g')) < 2 THEN
    RAISE EXCEPTION 'Nama barang tidak valid. Gunakan huruf atau angka yang jelas.';
  END IF;

  -- Per-device rate limit: max 3 reports per 10 minutes
  SELECT count(*)::integer INTO v_recent_10m
  FROM public.reports r
  WHERE r.reporter_id = NEW.reporter_id
    AND r.created_at > now() - interval '10 minutes';

  IF v_recent_10m >= 3 THEN
    RAISE EXCEPTION 'Terlalu banyak laporan dalam waktu singkat. Mohon tunggu 10 menit sebelum mengirim laporan baru.';
  END IF;

  -- Per-device daily limit: max 10 reports per 24 hours
  SELECT count(*)::integer INTO v_recent_24h
  FROM public.reports r
  WHERE r.reporter_id = NEW.reporter_id
    AND r.created_at > now() - interval '24 hours';

  IF v_recent_24h >= 10 THEN
    RAISE EXCEPTION 'Batas harian laporan tercapai (maksimal 10 laporan per 24 jam). Silakan coba lagi besok.';
  END IF;

  -- Global burst limit to stop rotating-UUID bots from flooding the database
  SELECT count(*)::integer INTO v_global_5m
  FROM public.reports r
  WHERE r.created_at > now() - interval '5 minutes';

  IF v_global_5m >= 25 THEN
    RAISE EXCEPTION 'Sistem sedang menerima banyak laporan. Mohon tunggu beberapa menit lalu coba kirim kembali.';
  END IF;

  -- Duplicate report suppression (same title + location + type within 1 hour)
  SELECT count(*)::integer INTO v_duplicate_count
  FROM public.reports r
  WHERE lower(btrim(r.title)) = lower(btrim(NEW.title))
    AND lower(btrim(r.location)) = lower(btrim(NEW.location))
    AND r.type = NEW.type
    AND r.status <> 'Rejected'
    AND r.created_at > now() - interval '1 hour';

  IF v_duplicate_count > 0 THEN
    RAISE EXCEPTION 'Laporan serupa (nama barang dan lokasi yang sama) baru saja dikirim dalam 1 jam terakhir.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_report_anti_spam() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_guard_report_anti_spam ON public.reports;
CREATE TRIGGER trg_guard_report_anti_spam
  BEFORE INSERT ON public.reports
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_report_anti_spam();

-- 3. Anti-spam guard for public.claims
CREATE OR REPLACE FUNCTION public.guard_claim_anti_spam()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_recent_10m integer;
  v_dup_active integer;
BEGIN
  IF public.is_ung_admin() THEN
    RETURN NEW;
  END IF;

  IF public.is_spam_text(NEW.evidence)
     OR public.is_spam_text(coalesce(NEW.last_seen_context, '')) THEN
    RAISE EXCEPTION 'Klaim ditolak otomatis karena terdeteksi mengandung tautan atau kata spam.';
  END IF;

  SELECT count(*)::integer INTO v_recent_10m
  FROM public.claims c
  WHERE c.claimant_id = NEW.claimant_id
    AND c.created_at > now() - interval '10 minutes';

  IF v_recent_10m >= 5 THEN
    RAISE EXCEPTION 'Terlalu banyak pengajuan klaim dalam waktu singkat. Mohon tunggu beberapa menit.';
  END IF;

  SELECT count(*)::integer INTO v_dup_active
  FROM public.claims c
  WHERE c.report_id = NEW.report_id
    AND c.claimant_id = NEW.claimant_id
    AND c.status IN ('Pending Review', 'More Information Needed', 'Approved');

  IF v_dup_active > 0 THEN
    RAISE EXCEPTION 'Anda sudah memiliki klaim aktif untuk barang ini. Pantau statusnya di menu Klaim Saya.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_claim_anti_spam() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_guard_claim_anti_spam ON public.claims;
CREATE TRIGGER trg_guard_claim_anti_spam
  BEFORE INSERT ON public.claims
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_claim_anti_spam();

-- 4. Anti-spam guard for public.chat_messages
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

  SELECT count(*)::integer INTO v_dup_recent
  FROM public.chat_messages m
  WHERE m.sender_id = NEW.sender_id
    AND lower(btrim(m.body)) = lower(btrim(NEW.body))
    AND m.created_at > now() - interval '15 seconds';

  IF v_dup_recent > 0 THEN
    RAISE EXCEPTION 'Pesan yang sama baru saja dikirim.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_chat_anti_spam() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_guard_chat_anti_spam ON public.chat_messages;
CREATE TRIGGER trg_guard_chat_anti_spam
  BEFORE INSERT ON public.chat_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_chat_anti_spam();

-- 5. Anti-spam guard for public.report_comments
CREATE OR REPLACE FUNCTION public.guard_comment_anti_spam()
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
    RAISE EXCEPTION 'Komentar ditolak otomatis karena terdeteksi mengandung tautan atau kata spam.';
  END IF;

  SELECT count(*)::integer INTO v_recent_1m
  FROM public.report_comments c
  WHERE c.author_id = NEW.author_id
    AND c.created_at > now() - interval '1 minute';

  IF v_recent_1m >= 8 THEN
    RAISE EXCEPTION 'Anda mengirim komentar terlalu cepat. Mohon tunggu sebentar.';
  END IF;

  SELECT count(*)::integer INTO v_dup_recent
  FROM public.report_comments c
  WHERE c.report_id = NEW.report_id
    AND c.author_id = NEW.author_id
    AND lower(btrim(c.body)) = lower(btrim(NEW.body))
    AND c.created_at > now() - interval '30 seconds';

  IF v_dup_recent > 0 THEN
    RAISE EXCEPTION 'Komentar yang sama baru saja dikirim pada laporan ini.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_comment_anti_spam() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_guard_comment_anti_spam ON public.report_comments;
CREATE TRIGGER trg_guard_comment_anti_spam
  BEFORE INSERT ON public.report_comments
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_comment_anti_spam();

-- 6. Anti-spam guard for public.direct_messages
CREATE OR REPLACE FUNCTION public.guard_dm_anti_spam()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_recent_1m integer;
BEGIN
  IF public.is_ung_admin() THEN
    RETURN NEW;
  END IF;

  IF public.is_spam_text(NEW.body) THEN
    RAISE EXCEPTION 'Pesan ditolak otomatis karena terdeteksi mengandung tautan atau kata spam.';
  END IF;

  SELECT count(*)::integer INTO v_recent_1m
  FROM public.direct_messages m
  WHERE m.sender_id = NEW.sender_id
    AND m.created_at > now() - interval '1 minute';

  IF v_recent_1m >= 15 THEN
    RAISE EXCEPTION 'Anda mengirim pesan terlalu cepat. Mohon tunggu sebentar.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_dm_anti_spam() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_guard_dm_anti_spam ON public.direct_messages;
CREATE TRIGGER trg_guard_dm_anti_spam
  BEFORE INSERT ON public.direct_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_dm_anti_spam();
