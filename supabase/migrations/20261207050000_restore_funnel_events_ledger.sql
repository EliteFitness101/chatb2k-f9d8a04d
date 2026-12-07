-- Restore the server-side funnel event ledger used by checkout attribution,
-- abandonment recovery, and No Cappn conversion reporting.
CREATE TABLE IF NOT EXISTS public.funnel_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rsid text,
  event_name text NOT NULL CHECK (length(event_name) BETWEEN 1 AND 64),
  props jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_funnel_events_occurred_at
  ON public.funnel_events (occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_funnel_events_name
  ON public.funnel_events (event_name);
CREATE INDEX IF NOT EXISTS idx_funnel_events_rsid_occurred_at
  ON public.funnel_events (rsid, occurred_at DESC);

ALTER TABLE public.funnel_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.funnel_events FROM anon, authenticated;
GRANT SELECT ON public.funnel_events TO authenticated;
GRANT ALL ON public.funnel_events TO service_role;

DROP POLICY IF EXISTS funnel_events_admin_read ON public.funnel_events;
CREATE POLICY funnel_events_admin_read
  ON public.funnel_events
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS funnel_events_public_insert ON public.funnel_events;
