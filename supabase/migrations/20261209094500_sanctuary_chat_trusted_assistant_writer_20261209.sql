-- Trusted assistant writer: member identity comes from auth.uid(); a server-only Vault secret
-- prevents browser clients from forging assistant-role messages.
create or replace function public.sanctuary_chat_save_assistant_message(
  p_id uuid,
  p_session_id uuid,
  p_content text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_headers jsonb := '{}'::jsonb;
  v_supplied_secret text;
  v_expected_secret text;
  v_content text := btrim(p_content);
begin
  if v_user_id is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  if p_id is null or p_session_id is null then
    raise exception 'message_and_session_id_required' using errcode = '22023';
  end if;
  if v_content is null or v_content = '' or char_length(v_content) > 24000 then
    raise exception 'invalid_assistant_content' using errcode = '22023';
  end if;

  begin
    v_headers := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  exception when others then
    v_headers := '{}'::jsonb;
  end;
  v_supplied_secret := v_headers ->> 'x-chatb2k-server-secret';

  select ds.decrypted_secret
    into v_expected_secret
    from vault.decrypted_secrets as ds
   where ds.name = 'chatb2k_sanctuary_assistant_writer_20261209'
   limit 1;

  if v_expected_secret is null or v_supplied_secret is distinct from v_expected_secret then
    raise exception 'trusted_server_writer_required' using errcode = '42501';
  end if;

  insert into public.chatb2k_messages (id, user_id, session_id, role, content)
  values (p_id, v_user_id, p_session_id, 'assistant', v_content);
end;
$function$;

revoke all on function public.sanctuary_chat_save_assistant_message(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.sanctuary_chat_save_assistant_message(uuid, uuid, text) to authenticated;
notify pgrst, 'reload schema';
