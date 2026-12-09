-- Controlled member-scoped gateway for Sanctuary chat persistence.
-- The underlying chatb2k_messages table remains service_role-only.
create or replace function public.sanctuary_chat_history(p_session_id uuid)
returns table (
  id uuid,
  role varchar(20),
  content text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $function$
  select m.id, m.role, m.content, m.created_at
    from public.chatb2k_messages as m
   where m.user_id = (select auth.uid())
     and m.session_id = p_session_id
     and m.role in ('user', 'assistant')
   order by m.created_at asc
   limit 100;
$function$;

create or replace function public.sanctuary_chat_save_message(
  p_id uuid,
  p_session_id uuid,
  p_role varchar(20),
  p_content text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_content text := btrim(p_content);
begin
  if v_user_id is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  if p_id is null or p_session_id is null then
    raise exception 'message_and_session_id_required' using errcode = '22023';
  end if;
  if p_role not in ('user', 'assistant') then
    raise exception 'invalid_message_role' using errcode = '22023';
  end if;
  if v_content is null or v_content = '' or char_length(v_content) > 12000 then
    raise exception 'invalid_message_content' using errcode = '22023';
  end if;

  insert into public.chatb2k_messages (id, user_id, session_id, role, content)
  values (p_id, v_user_id, p_session_id, p_role, v_content);
end;
$function$;

revoke all on function public.sanctuary_chat_history(uuid) from public, anon, authenticated;
revoke all on function public.sanctuary_chat_save_message(uuid, uuid, varchar, text) from public, anon, authenticated;
grant execute on function public.sanctuary_chat_history(uuid) to authenticated;
grant execute on function public.sanctuary_chat_save_message(uuid, uuid, varchar, text) to authenticated;

notify pgrst, 'reload schema';
