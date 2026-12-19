-- WorldLink Communications Ltd. | Region 7 | NBU-6
-- Access levels for aop-dashboard.html: admin, editor, technical, viewer.
-- Run once in the Supabase SQL Editor, after aop-dashboard-setup.sql.
-- Admins come from public.worldlink_admins (is_worldlink_admin()); everyone else is listed here by login email.
create table if not exists public.aop_dashboard_members (
 email text primary key check (email = lower(email) and email like '%@%'),
 name text,
 role text not null check (role in ('editor','technical','viewer')),
 added_by uuid default auth.uid() references auth.users(id),
 added_at timestamptz not null default now()
);
alter table public.aop_dashboard_members enable row level security;
revoke all on public.aop_dashboard_members from anon;
grant select, insert, update, delete on public.aop_dashboard_members to authenticated;

-- The signed-in person's level: 'admin', 'editor', 'technical', 'viewer', or null (no access).
create or replace function public.aop_dashboard_role() returns text
language sql stable security definer set search_path = '' as $$
  select case
    when public.is_worldlink_admin() then 'admin'
    else (select m.role from public.aop_dashboard_members m
          where m.email = lower(coalesce(auth.jwt() ->> 'email', '')))
  end
$$;
revoke all on function public.aop_dashboard_role() from public, anon;
grant execute on function public.aop_dashboard_role() to authenticated;

-- Members list: admins manage it; each person can read their own row.
drop policy if exists "Admins manage dashboard members" on public.aop_dashboard_members;
create policy "Admins manage dashboard members" on public.aop_dashboard_members for all to authenticated
 using (public.is_worldlink_admin()) with check (public.is_worldlink_admin());
drop policy if exists "Members read own row" on public.aop_dashboard_members;
create policy "Members read own row" on public.aop_dashboard_members for select to authenticated
 using (email = lower(coalesce(auth.jwt() ->> 'email', '')));

-- Dashboard data: anyone with a level can read; writes depend on the level.
-- Technical people may only write technical documents (kpis rows whose id starts with "tech-"), support ticket uploads (sites rows whose id starts with "tk-"), Achham field entries and photos (sites rows whose id starts with "achf-") and notes (logs).
drop policy if exists "Admins manage AOP dashboard" on public.aop_dashboard_docs;
drop policy if exists "Dashboard members read" on public.aop_dashboard_docs;
drop policy if exists "Dashboard members write" on public.aop_dashboard_docs;
create policy "Dashboard members read" on public.aop_dashboard_docs for select to authenticated
 using (public.aop_dashboard_role() is not null);
create policy "Dashboard members write" on public.aop_dashboard_docs for all to authenticated
 using (public.aop_dashboard_role() in ('admin','editor')
        or (public.aop_dashboard_role() = 'technical' and ((col = 'kpis' and id like 'tech-%') or col = 'logs' or (col = 'sites' and (id like 'tk-%' or id like 'achf-%')))))
 with check (public.aop_dashboard_role() in ('admin','editor')
        or (public.aop_dashboard_role() = 'technical' and ((col = 'kpis' and id like 'tech-%') or col = 'logs' or (col = 'sites' and (id like 'tk-%' or id like 'achf-%')))));
