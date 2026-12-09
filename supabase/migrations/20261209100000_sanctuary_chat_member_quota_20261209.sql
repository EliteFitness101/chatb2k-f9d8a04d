-- Per-member request caps for paid OpenAI streaming calls.
create table if not exists public.sanctuary_chat_usage_windows (
  user_id uuid not null,
  window_seconds integer not null check (window_seconds in (600, 86400)),
  window_start timestamptz not null,
  request_count integer not null default 0 check (request_count >= 0),
  primary key (user_id, window_seconds, window_start)
);

alter table public.sanctuary_chat_usage_windows enable row level security;
revoke all on table public.sanctuary_chat_usage_windows from public, anon, authenticated;

create or replace function public.sanctuary_chat_consume_quota()
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_now timestamptz := now();
  v_window_seconds integer;
  v_window_limit integer;
  v_window_start timestamptz;
  v_count integer;
  v_allowed boolean := true;
begin
  if v_user_id is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;

  delete from public.sanctuary_chat_usage_windows
   where user_id = v_user_id
     and window_start < v_now - interval '2 days';

  for v_window_seconds, v_window_limit in
    select caps.window_seconds, caps.window_limit
      from (values (600, 10), (86400, 100)) as caps(window_seconds, window_limit)
  loop
    v_window_start := to_timestamp(
      floor(extract(epoch from v_now) / v_window_seconds) * v_window_seconds
    );

    insert into public.sanctuary_chat_usage_windows (user_id, window_seconds, window_start, request_count)
    values (v_user_id, v_window_seconds, v_window_start, 1)
    on conflict (user_id, window_seconds, window_start)
    do update set request_count = public.sanctuary_chat_usage_windows.request_count + 1
    returning request_count into v_count;

    if v_count > v_window_limit then
      v_allowed := false;
    end if;
  end loop;

  return v_allowed;
end;
$function$;

revoke all on function public.sanctuary_chat_consume_quota() from public, anon, authenticated;
grant execute on function public.sanctuary_chat_consume_quota() to authenticated;
notify pgrst, 'reload schema';
