-- WorldLink Communications Ltd. | Region 7 | NBU-6
-- Public "this month at a glance" figures shown on the dashboard login page.
-- Run once in the Supabase SQL Editor, after aop-dashboard-roles.sql.
-- Anyone with the link can read this one row; only signed-in admins, editors and technical members can update it.
create table if not exists public.aop_public_glance (
 id text primary key,
 data jsonb not null,
 updated_at timestamptz not null default now()
);
alter table public.aop_public_glance enable row level security;
grant select on public.aop_public_glance to anon, authenticated;
grant insert, update on public.aop_public_glance to authenticated;

drop policy if exists "Anyone reads the glance" on public.aop_public_glance;
create policy "Anyone reads the glance" on public.aop_public_glance for select to anon, authenticated using (true);
drop policy if exists "Members update the glance" on public.aop_public_glance;
create policy "Members update the glance" on public.aop_public_glance for all to authenticated
 using (public.aop_dashboard_role() in ('admin','editor','technical'))
 with check (public.aop_dashboard_role() in ('admin','editor','technical') and id = 'nbu6');
