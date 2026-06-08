-- ============================================================================
-- PoE Planner — Supabase schema (auth + plan versioning, NikahNoor-style)
--
-- Run this once in the Supabase SQL editor (Dashboard -> SQL -> New query).
-- Model: open registration with admin approval.
--   * Anyone may sign up (email/password or Google).
--   * A new account is created as status = 'pending' and can see/save NOTHING.
--   * You (an admin) flip status to 'approved' to grant access.
--   * Row Level Security enforces all of this at the database level, so a
--     pending or non-owner user gets zero rows even via direct API access.
-- ============================================================================

-- ── profiles: one row per auth user, holds approval status + role ───────────
create table if not exists public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  email         text,
  display_name  text default '',
  role          text not null default 'user'    check (role   in ('user', 'admin')),
  status        text not null default 'pending'  check (status in ('pending', 'approved', 'blocked')),
  created_at    timestamptz not null default now()
);

-- ── plans: a named site/closet container owned by one user ──────────────────
create table if not exists public.plans (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  name        text not null,
  site        text default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists plans_user_idx on public.plans (user_id);

-- ── plan_versions: immutable snapshots (the versioning core) ────────────────
create table if not exists public.plan_versions (
  id              bigint generated always as identity primary key,
  plan_id         bigint not null references public.plans (id) on delete cascade,
  version_no      int not null,
  data            jsonb not null,
  diagnostics     jsonb,
  note            text default '',
  created_at      timestamptz not null default now(),
  unique (plan_id, version_no)
);
create index if not exists plan_versions_plan_idx on public.plan_versions (plan_id);

-- ── helper predicates (used by the policies below) ──────────────────────────
create or replace function public.is_approved()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and status = 'approved'
  );
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and status = 'approved'
  );
$$;

-- ── auto-create a pending profile whenever someone signs up ─────────────────
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ── enable Row Level Security ───────────────────────────────────────────────
alter table public.profiles      enable row level security;
alter table public.plans         enable row level security;
alter table public.plan_versions enable row level security;

-- profiles: you can read your own row; admins can read/manage everyone.
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles
  for select using (id = auth.uid() or public.is_admin());

drop policy if exists profiles_admin_update on public.profiles;
create policy profiles_admin_update on public.profiles
  for update using (public.is_admin()) with check (public.is_admin());

-- plans: full access only to the approved owner (admins may read all).
drop policy if exists plans_owner_all on public.plans;
create policy plans_owner_all on public.plans
  for all
  using  ((user_id = auth.uid() and public.is_approved()) or public.is_admin())
  with check (user_id = auth.uid() and public.is_approved());

-- plan_versions: access governed by the parent plan's ownership + approval.
drop policy if exists plan_versions_owner_all on public.plan_versions;
create policy plan_versions_owner_all on public.plan_versions
  for all
  using (
    public.is_admin() or exists (
      select 1 from public.plans p
      where p.id = plan_versions.plan_id
        and p.user_id = auth.uid()
        and public.is_approved()
    )
  )
  with check (
    exists (
      select 1 from public.plans p
      where p.id = plan_versions.plan_id
        and p.user_id = auth.uid()
        and public.is_approved()
    )
  );

-- keep plans.updated_at fresh when a new version is added
create or replace function public.touch_plan()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.plans set updated_at = now() where id = new.plan_id;
  return new;
end;
$$;
drop trigger if exists on_version_added on public.plan_versions;
create trigger on_version_added
  after insert on public.plan_versions
  for each row execute function public.touch_plan();

-- ============================================================================
-- AFTER you sign up once, make YOURSELF the admin (and approve yourself):
--
--   update public.profiles
--     set role = 'admin', status = 'approved'
--     where email = 'YOUR_EMAIL_HERE';
--
-- From then on you approve others from the dashboard (Table editor ->
-- profiles -> set status = 'approved') or from the in-app admin panel.
-- ============================================================================
