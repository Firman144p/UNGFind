-- UNG Find — Migration 0008: Enable Supabase Realtime for public.reports
-- Safe to run on existing Supabase databases where previous migrations were applied.
-- Allows live notifications when a new lost item report is submitted or published.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.reports;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
