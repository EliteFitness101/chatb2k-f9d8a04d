-- Persist the confirmed Telegram administrator identity used by the onboarding Mini App.
create table if not exists public.chatb2k_telegram_admins (
  telegram_user_id bigint primary key,
  email text not null,
  role_code text not null check (role_code in ('super_admin', 'workspace_admin')),
  status text not null default 'active' check (status in ('active', 'suspended')),
  authorized_by text not null,
  authorization_note text not null,
  authorized_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.chatb2k_telegram_admins enable row level security;
revoke all on table public.chatb2k_telegram_admins from anon, authenticated;
grant all on table public.chatb2k_telegram_admins to service_role;

insert into public.chatb2k_telegram_admins (
  telegram_user_id, email, role_code, status, authorized_by, authorization_note
) values (
  6787637261,
  'ceo@resofit.fit',
  'super_admin',
  'active',
  'CEO-confirmed',
  'Explicit user confirmation in ChatGPT on 2026-12-03 for ChatB2K managed-bot administrator confirmations.'
)
on conflict (telegram_user_id) do update set
  email = excluded.email,
  role_code = excluded.role_code,
  status = excluded.status,
  authorized_by = excluded.authorized_by,
  authorization_note = excluded.authorization_note,
  authorized_at = now(),
  updated_at = now();

create index if not exists client_bot_provisioning_owner_username_status_idx
  on public.client_bot_provisioning_jobs (requested_by_telegram_id, proposed_bot_username, status, created_at desc);

create unique index if not exists client_bot_provisioning_pending_username_uidx
  on public.client_bot_provisioning_jobs (lower(proposed_bot_username))
  where status = 'requested' and proposed_bot_username is not null;
