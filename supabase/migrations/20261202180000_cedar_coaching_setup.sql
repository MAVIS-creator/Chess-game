alter table public.coach_profiles
  add column if not exists learning_focus text not null default ''
    check (learning_focus in ('', 'openings', 'tactics', 'endgames')),
  add column if not exists coaching_setup_completed boolean not null default false,
  add column if not exists automatic_level boolean not null default true,
  add column if not exists automatic_style boolean not null default true;
