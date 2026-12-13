-- Break the existing agency-membership RLS cycle without broadening tenant access.
create schema if not exists private;

create or replace function private.no_cappn_user_owns_agency(p_agency_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.no_cappn_agencies a
    where a.id = p_agency_id
      and a.created_by = (select auth.uid())
  );
$function$;

revoke all on function private.no_cappn_user_owns_agency(uuid) from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.no_cappn_user_owns_agency(uuid) to authenticated;

drop policy if exists no_cappn_memberships_owner_bootstrap on public.no_cappn_agency_memberships;
create policy no_cappn_memberships_owner_bootstrap
on public.no_cappn_agency_memberships
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and role = 'owner'
  and status = 'active'
  and private.no_cappn_user_owns_agency(agency_id)
);
