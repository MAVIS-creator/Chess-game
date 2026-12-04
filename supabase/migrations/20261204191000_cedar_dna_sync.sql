-- Opt-in private DNA snapshot; compare-and-swap prevents silent overwrites.
create table if not exists public.cedar_dna_sync (
 user_id uuid primary key references auth.users(id) on delete cascade,
 revision bigint not null default 1 check(revision>0),
 snapshot jsonb not null check(jsonb_typeof(snapshot)='object' and octet_length(snapshot::text)<=100000),
 updated_at timestamptz not null default now()
);
alter table public.cedar_dna_sync enable row level security;
revoke all on public.cedar_dna_sync from anon,authenticated;
grant select,insert,update,delete on public.cedar_dna_sync to authenticated;
create policy "own dna select" on public.cedar_dna_sync for select to authenticated using (auth.uid()=user_id);
create policy "own dna insert" on public.cedar_dna_sync for insert to authenticated with check (auth.uid()=user_id);
create policy "own dna update" on public.cedar_dna_sync for update to authenticated using (auth.uid()=user_id) with check (auth.uid()=user_id);
create policy "own dna delete" on public.cedar_dna_sync for delete to authenticated using (auth.uid()=user_id);
