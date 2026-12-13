-- No Cappn production readiness: isolate operator host writes from member reads
-- and add an explicit, non-renewing seven-day agency pilot.
drop policy if exists no_cappn_hosts_operator_manage on public.no_cappn_agency_hosts;
revoke insert, update on public.no_cappn_agency_hosts from authenticated;

create table if not exists public.no_cappn_agency_trials (
  agency_id uuid primary key references public.no_cappn_agencies(id) on delete cascade,
  started_at timestamptz not null,
  ends_at timestamptz not null,
  terms_accepted_at timestamptz not null,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint no_cappn_agency_trials_seven_days check (ends_at = started_at + interval '7 days')
);

alter table public.no_cappn_agency_trials enable row level security;
revoke all on public.no_cappn_agency_trials from anon, authenticated;
grant select, insert on public.no_cappn_agency_trials to authenticated;

drop policy if exists no_cappn_agency_trials_member_read on public.no_cappn_agency_trials;
create policy no_cappn_agency_trials_member_read
on public.no_cappn_agency_trials for select to authenticated
using (exists (
  select 1 from public.no_cappn_agency_memberships m
  where m.agency_id = no_cappn_agency_trials.agency_id
    and m.user_id = (select auth.uid())
    and m.status = 'active'
));

drop policy if exists no_cappn_agency_trials_owner_insert on public.no_cappn_agency_trials;
create policy no_cappn_agency_trials_owner_insert
on public.no_cappn_agency_trials for insert to authenticated
with check (
  created_by = (select auth.uid())
  and terms_accepted_at is not null
  and exists (
    select 1 from public.no_cappn_agency_memberships m
    where m.agency_id = no_cappn_agency_trials.agency_id
      and m.user_id = (select auth.uid())
      and m.role in ('owner','admin')
      and m.status = 'active'
  )
);

create or replace function public.create_no_cappn_agency_with_trial(
  p_name text,
  p_slug text,
  p_accept_trial_terms boolean
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_agency_id uuid;
  v_now timestamptz := now();
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_accept_trial_terms is not true then
    raise exception 'Accept the seven-day pilot terms before continuing' using errcode = '22023';
  end if;
  if p_name is null or length(trim(p_name)) not between 2 and 120 then
    raise exception 'Agency name must be between 2 and 120 characters' using errcode = '22023';
  end if;
  if p_slug is null or p_slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' then
    raise exception 'Agency slug must be lowercase alphanumeric words separated by hyphens' using errcode = '22023';
  end if;

  insert into public.no_cappn_agencies (name, slug, created_by)
  values (trim(p_name), p_slug, v_user_id)
  returning id into v_agency_id;

  insert into public.no_cappn_agency_memberships (agency_id, user_id, role, status)
  values (v_agency_id, v_user_id, 'owner', 'active');

  insert into public.no_cappn_agency_trials (
    agency_id, started_at, ends_at, terms_accepted_at, created_by
  ) values (
    v_agency_id, v_now, v_now + interval '7 days', v_now, v_user_id
  );

  return v_agency_id;
end;
$function$;

revoke all on function public.create_no_cappn_agency_with_trial(text, text, boolean) from public, anon;
grant execute on function public.create_no_cappn_agency_with_trial(text, text, boolean) to authenticated;

create or replace function public.start_no_cappn_agency_trial(
  p_agency_id uuid,
  p_accept_terms boolean
)
returns timestamptz
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_now timestamptz := now();
  v_ends_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_accept_terms is not true then
    raise exception 'Accept the seven-day pilot terms before continuing' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.no_cappn_agency_memberships m
    where m.agency_id = p_agency_id
      and m.user_id = v_user_id
      and m.role in ('owner','admin')
      and m.status = 'active'
  ) then
    raise exception 'Only an active agency owner or admin can start the pilot' using errcode = '42501';
  end if;

  insert into public.no_cappn_agency_trials (
    agency_id, started_at, ends_at, terms_accepted_at, created_by
  ) values (
    p_agency_id, v_now, v_now + interval '7 days', v_now, v_user_id
  ) on conflict (agency_id) do nothing;

  select t.ends_at into v_ends_at
  from public.no_cappn_agency_trials t
  where t.agency_id = p_agency_id;

  return v_ends_at;
end;
$function$;

revoke all on function public.start_no_cappn_agency_trial(uuid, boolean) from public, anon;
grant execute on function public.start_no_cappn_agency_trial(uuid, boolean) to authenticated;
