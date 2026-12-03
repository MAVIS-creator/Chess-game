-- Pending isolated testing and approved deployment; no production writes.
begin;
create table if not exists public.cedar_external_accounts (
 user_id uuid not null references auth.users(id) on delete cascade,
 platform text not null check(platform in ('chesscom','lichess')),
 username text not null check(username ~ '^[a-zA-Z0-9_-]{2,30}$'),
 updated_at timestamptz not null default now(),
 last_import_at timestamptz,
 primary key(user_id,platform)
);
alter table public.cedar_external_accounts enable row level security;
-- All reads/writes go through the authenticated Cedar Hub service, which scopes
-- each query to the verified JWT subject. No direct client access.
revoke all on public.cedar_external_accounts from public,anon,authenticated;
grant select,insert,update,delete on public.cedar_external_accounts to service_role;
commit;
