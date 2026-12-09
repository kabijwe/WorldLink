-- WorldLink Communications Ltd. | Region 7 | NBU-6
-- Run once in Supabase SQL Editor after replacing the admin email below.
create table if not exists public.worldlink_admins (
 user_id uuid primary key references auth.users(id) on delete cascade,
 email text not null unique, role text not null default 'admin' check(role in ('admin','super_admin')),
 is_active boolean not null default true, created_at timestamptz not null default now()
);
create table if not exists public.daily_branch_reports (
 id uuid primary key default gen_random_uuid(), report_date date not null default current_date,
 region text not null default 'Region 7', unit_code text not null default 'NBU-6',
 branch_name text, metrics jsonb not null default '{}'::jsonb check(jsonb_typeof(metrics)='object'),
 notes text, created_by uuid references auth.users(id), created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.monthly_performance (
 id uuid primary key default gen_random_uuid(), month_start date not null,
 region text not null default 'Region 7', unit_code text not null default 'NBU-6',
 branch_name text, metrics jsonb not null default '{}'::jsonb check(jsonb_typeof(metrics)='object'),
 notes text, created_by uuid references auth.users(id), created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(), constraint monthly_start_first check(extract(day from month_start)=1)
);
create index if not exists daily_reports_date_idx on public.daily_branch_reports(report_date desc);
create index if not exists monthly_reports_date_idx on public.monthly_performance(month_start desc);
create or replace function public.is_worldlink_admin() returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.worldlink_admins a where a.user_id=(select auth.uid()) and a.is_active=true); $$;
revoke all on function public.is_worldlink_admin() from public;
grant execute on function public.is_worldlink_admin() to authenticated;
alter table public.worldlink_admins enable row level security;
alter table public.daily_branch_reports enable row level security;
alter table public.monthly_performance enable row level security;
-- Public staff portal: anonymous visitors may read branch reports only.
-- Anonymous users receive no INSERT/UPDATE/DELETE privileges.
grant select on public.daily_branch_reports to anon;
drop policy if exists "Public read daily branch reports" on public.daily_branch_reports;
create policy "Public read daily branch reports" on public.daily_branch_reports
 for select to anon using (true);
grant select on public.monthly_performance to anon;
drop policy if exists "Public read monthly performance" on public.monthly_performance;
create policy "Public read monthly performance" on public.monthly_performance
 for select to anon using (true);

grant select on public.worldlink_admins to authenticated;
drop policy if exists "Admins read own profile" on public.worldlink_admins;
create policy "Admins read own profile" on public.worldlink_admins for select to authenticated using(user_id=(select auth.uid()));
grant select,insert,update,delete on public.daily_branch_reports to authenticated;
drop policy if exists "Authorized admins manage daily" on public.daily_branch_reports;
create policy "Authorized admins manage daily" on public.daily_branch_reports for all to authenticated using(public.is_worldlink_admin()) with check(public.is_worldlink_admin());
grant select,insert,update,delete on public.monthly_performance to authenticated;
drop policy if exists "Authorized admins manage monthly" on public.monthly_performance;
create policy "Authorized admins manage monthly" on public.monthly_performance for all to authenticated using(public.is_worldlink_admin()) with check(public.is_worldlink_admin());
do $$ declare v_id uuid; v_email text; begin
 select id,email into v_id,v_email from auth.users where lower(email)=lower('kabijwe@gmail.com');
 if v_id is null then raise exception 'Admin email not found. Replace kabijwe@gmail.com with the exact Supabase Auth email.'; end if;
 insert into public.worldlink_admins(user_id,email,role,is_active) values(v_id,v_email,'super_admin',true)
 on conflict(user_id) do update set email=excluded.email,role='super_admin',is_active=true;
end $$;
