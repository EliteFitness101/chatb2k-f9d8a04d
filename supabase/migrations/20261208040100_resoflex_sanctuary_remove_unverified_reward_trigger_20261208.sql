-- The production profile table is a separate Telegram identity schema.
-- The legacy Sanctuary profile reward contract is not present in production.
-- Remove the unverified reward trigger so member weight logging remains atomic
-- and functional without writing to an unrelated profile model.
drop trigger if exists weight_logs_award_member_rewards on public.weight_logs;
drop function if exists public.award_sanctuary_weight_log_rewards();

notify pgrst, 'reload schema';
