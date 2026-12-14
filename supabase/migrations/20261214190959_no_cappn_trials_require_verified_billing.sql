revoke insert, update, delete, truncate, references, trigger on public.no_cappn_agency_trials from anon, authenticated;
grant select on public.no_cappn_agency_trials to authenticated;
drop policy if exists no_cappn_agency_trials_owner_insert on public.no_cappn_agency_trials;
revoke all on function public.create_no_cappn_agency_with_trial(text,text,boolean) from public, anon, authenticated;
revoke all on function public.start_no_cappn_agency_trial(uuid,boolean) from public, anon, authenticated;
