-- Additive correction: invitation roles must match the existing membership role model.
-- This preserves existing pending/accepted invitation rows and only broadens the allowed role set.
alter table public.no_cappn_agency_invites
  drop constraint if exists no_cappn_agency_invites_role_check;

alter table public.no_cappn_agency_invites
  add constraint no_cappn_agency_invites_role_check
  check (role = any (array['owner','manager','staff','admin','member']));