-- WorldLink Communications Ltd. | Region 7 | NBU-6
-- Storage for aop-dashboard.html (daily entries, KPI and AOP overrides, notes/activity log, expansion sites).
-- Run once in the Supabase SQL Editor, after supabase-setup.sql (it relies on public.is_worldlink_admin()).
create table if not exists public.aop_dashboard_docs (
 col text not null check (col in ('days','months','kpis','logs','sites')),
 id text not null check (char_length(id) between 1 and 60),
 data jsonb not null default '{}'::jsonb check (jsonb_typeof(data)='object'),
 updated_by uuid default auth.uid() references auth.users(id),
 updated_at timestamptz not null default now(),
 primary key (col, id)
);
create or replace function public.aop_dashboard_touch() returns trigger language plpgsql set search_path='' as $$
begin new.updated_at := now(); new.updated_by := auth.uid(); return new; end $$;
drop trigger if exists aop_dashboard_touch on public.aop_dashboard_docs;
create trigger aop_dashboard_touch before insert or update on public.aop_dashboard_docs
 for each row execute function public.aop_dashboard_touch();
alter table public.aop_dashboard_docs enable row level security;
-- Only active WorldLink admins can read or change dashboard data. Anonymous visitors get nothing.
revoke all on public.aop_dashboard_docs from anon;
grant select, insert, update, delete on public.aop_dashboard_docs to authenticated;
drop policy if exists "Admins manage AOP dashboard" on public.aop_dashboard_docs;
create policy "Admins manage AOP dashboard" on public.aop_dashboard_docs for all to authenticated
 using (public.is_worldlink_admin()) with check (public.is_worldlink_admin());
