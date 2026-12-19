-- Lets technical (field team) accounts save Achham field entries: material used at GPS points, progress marks, new poles and photos.
-- They still cannot change the BOM, receipts, issues or settings. Run once in Supabase: SQL editor > New query > paste > Run.
drop policy if exists "Dashboard members write" on public.aop_dashboard_docs;
create policy "Dashboard members write" on public.aop_dashboard_docs for all to authenticated
 using (public.aop_dashboard_role() in ('admin','editor')
        or (public.aop_dashboard_role() = 'technical' and ((col = 'kpis' and id like 'tech-%') or col = 'logs' or (col = 'sites' and (id like 'tk-%' or id like 'achf-%')))))
 with check (public.aop_dashboard_role() in ('admin','editor')
        or (public.aop_dashboard_role() = 'technical' and ((col = 'kpis' and id like 'tech-%') or col = 'logs' or (col = 'sites' and (id like 'tk-%' or id like 'achf-%')))));
