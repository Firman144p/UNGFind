-- Enforce the same image cap for projects that already ran migration 0002.
-- Photos are private and compressed to WebP by the app before upload.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('report-photos', 'report-photos', false, 1048576, ARRAY['image/webp'])
ON CONFLICT (id) DO UPDATE
SET
  public = false,
  file_size_limit = 1048576,
  allowed_mime_types = ARRAY['image/webp'];

