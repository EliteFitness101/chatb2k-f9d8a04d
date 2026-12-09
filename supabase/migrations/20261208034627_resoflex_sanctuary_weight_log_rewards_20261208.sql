-- Awards the explicit Sanctuary dashboard reward contract for each inserted log.
-- The SECURITY DEFINER trigger is not callable directly by API roles.
create or replace function public.award_sanctuary_weight_log_rewards()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  update public.profiles
     set xp = xp + 10,
         points = points + 5,
         updated_at = now()
   where id = new.user_id;

  if not found then
    raise exception 'weight_log_profile_not_found';
  end if;

  return new;
end;
$function$;

revoke all on function public.award_sanctuary_weight_log_rewards() from public, anon, authenticated;

create trigger weight_logs_award_member_rewards
after insert on public.weight_logs
for each row
execute function public.award_sanctuary_weight_log_rewards();
