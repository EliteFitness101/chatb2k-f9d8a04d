-- No Cappn additive access-control hardening.
-- Removes anonymous table access and destructive authenticated table privileges.
-- Preserves service_role access and all existing records.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT schemaname, tablename
    FROM pg_tables
    WHERE schemaname='public' AND tablename LIKE 'no_cappn_%'
  LOOP
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE %I.%I FROM anon', r.schemaname, r.tablename);
    EXECUTE format('REVOKE DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE %I.%I FROM authenticated', r.schemaname, r.tablename);
  END LOOP;
END $$;

ALTER TABLE public.no_cappn_agency_memberships
  DROP CONSTRAINT IF EXISTS no_cappn_agency_memberships_role_check;
ALTER TABLE public.no_cappn_agency_memberships
  ADD CONSTRAINT no_cappn_agency_memberships_role_check
  CHECK (role IN ('owner','manager','staff','admin','member'));

ALTER TABLE public.no_cappn_agency_invites
  DROP CONSTRAINT IF EXISTS no_cappn_agency_invites_role_check;
ALTER TABLE public.no_cappn_agency_invites
  ADD CONSTRAINT no_cappn_agency_invites_role_check
  CHECK (role IN ('manager','staff','admin','member'));
