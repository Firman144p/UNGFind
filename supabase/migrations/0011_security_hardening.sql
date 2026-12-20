-- UNG Find — Migration 0011: Security Hardening Pass (v1.0.0)
-- Safe to run multiple times (idempotent) in the Supabase SQL Editor.
-- Tightens storage folder isolation and restricts internal helper RPC privileges.

-- 1. Enforce strict 'reports/' prefix on the report photo DELETE policy
--    so it never overlaps with 'chat/<scope>/<uid>/...' storage objects.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'storage' AND table_name = 'objects'
  ) THEN
    DROP POLICY IF EXISTS "Owner or admin can delete report photos" ON storage.objects;
    CREATE POLICY "Owner or admin can delete report photos"
      ON storage.objects
      FOR DELETE
      TO authenticated
      USING (
        bucket_id = 'report-photos'
        AND public.is_ung_user()
        AND (storage.foldername(name))[1] = 'reports'
        AND (
          (storage.foldername(name))[2] = auth.uid()::text
          OR public.is_ung_admin()
        )
      );
  END IF;
END $$;

-- 2. Restrict direct execution of internal pickup-code generator helper.
--    It is only invoked server-side by public.guard_claim_updates() (SECURITY DEFINER).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'generate_pickup_code'
  ) THEN
    REVOKE ALL ON FUNCTION public.generate_pickup_code() FROM PUBLIC;
    REVOKE ALL ON FUNCTION public.generate_pickup_code() FROM anon, authenticated;
  END IF;
END $$;

-- 3. Ensure internal trigger functions cannot be invoked directly by PUBLIC/anon.
DO $$
DECLARE
  fn_name text;
BEGIN
  FOREACH fn_name IN ARRAY ARRAY[
    'protect_profile_fields',
    'guard_report_updates',
    'guard_claim_updates',
    'guard_direct_message_updates',
    'guard_report_comment_updates',
    'enforce_not_restricted',
    'audit_report_delete',
    'audit_claim_delete',
    'set_comment_reporter_flag',
    'populate_direct_thread_fields',
    'touch_direct_thread_on_message'
  ]
  LOOP
    IF EXISTS (
      SELECT 1
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = fn_name
    ) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION public.%I() FROM PUBLIC', fn_name);
    END IF;
  END LOOP;
END $$;
