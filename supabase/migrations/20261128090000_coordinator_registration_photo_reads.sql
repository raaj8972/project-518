-- Allow the assigned event coordinator to sign participant photos for the roster.
-- The shared helper enforces current-session, uploader, admin, and event ownership checks.
DROP POLICY IF EXISTS coordinator_registration_photo_read ON storage.objects;
CREATE POLICY coordinator_registration_photo_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'registration-photos'
    AND public.can_read_private_storage_object(bucket_id, name)
  );
