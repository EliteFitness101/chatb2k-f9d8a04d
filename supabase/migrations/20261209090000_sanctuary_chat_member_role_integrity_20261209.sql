-- Restrict authenticated member RPC writes to member-authored prompts only.
-- Assistant output must only be persisted by a separately trusted server-side writer.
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
  if p_role is distinct from 'user' then
    raise exception 'member_user_role_required' using errcode = '42501';
  end if;
  if v_content is null or v_content = '' or char_length(v_content) > 12000 then
    raise exception 'invalid_message_content' using errcode = '22023';
  end if;

  insert into public.chatb2k_messages (id, user_id, session_id, role, content)
  values (p_id, v_user_id, p_session_id, 'user', v_content);
end;
$function$;

revoke all on function public.sanctuary_chat_save_message(uuid, uuid, varchar, text) from public, anon, authenticated;
grant execute on function public.sanctuary_chat_save_message(uuid, uuid, varchar, text) to authenticated;
notify pgrst, 'reload schema';
