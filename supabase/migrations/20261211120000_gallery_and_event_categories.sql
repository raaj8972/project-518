-- Gallery category profiles & event_categories order_position alignment
BEGIN;

-- 1. Allow admins to control public /gallery category profiles and whether the picker appears
DO $$
BEGIN
  IF to_regclass('public.gallery_settings') IS NOT NULL THEN
    ALTER TABLE public.gallery_settings
      ADD COLUMN IF NOT EXISTS show_profile_selector boolean NOT NULL DEFAULT true,
      ADD COLUMN IF NOT EXISTS profile_categories jsonb;

    INSERT INTO public.gallery_settings (id)
    VALUES (1)
    ON CONFLICT (id) DO NOTHING;

    -- Remove stale permissive id=1 update policy; admin/gallery scope policies govern writes.
    DROP POLICY IF EXISTS gallery_settings_update ON public.gallery_settings;
  END IF;
END $$;

-- 2. Align event_categories ordering column and backfill NULL order_position values
DO $$
BEGIN
  IF to_regclass('public.event_categories') IS NOT NULL THEN
    ALTER TABLE public.event_categories
      ADD COLUMN IF NOT EXISTS order_position integer,
      ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

    UPDATE public.event_categories AS ec
    SET order_position = ranked.rn
    FROM (
      SELECT id, row_number() OVER (ORDER BY COALESCE(order_position, 2147483647), id) AS rn
      FROM public.event_categories
    ) AS ranked
    WHERE ec.id = ranked.id
      AND ec.order_position IS NULL;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
