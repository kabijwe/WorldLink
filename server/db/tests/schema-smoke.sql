DO $$
BEGIN
  IF to_regclass('public.app_users') IS NULL THEN
    RAISE EXCEPTION 'Missing app_users table';
  END IF;
  IF to_regclass('public.worldlink_admins') IS NULL THEN
    RAISE EXCEPTION 'Missing worldlink_admins table';
  END IF;
  IF to_regclass('public.daily_branch_reports') IS NULL THEN
    RAISE EXCEPTION 'Missing daily_branch_reports table';
  END IF;
  IF to_regclass('public.monthly_performance') IS NULL THEN
    RAISE EXCEPTION 'Missing monthly_performance table';
  END IF;
  IF to_regclass('public.aop_dashboard_docs') IS NULL THEN
    RAISE EXCEPTION 'Missing aop_dashboard_docs table';
  END IF;
  IF to_regclass('public.aop_dashboard_members') IS NULL THEN
    RAISE EXCEPTION 'Missing aop_dashboard_members table';
  END IF;
  IF to_regclass('public.aop_public_glance') IS NULL THEN
    RAISE EXCEPTION 'Missing aop_public_glance table';
  END IF;
END
$$;

-- Verify JSON object constraints and source-compatible AOP collection names.
INSERT INTO aop_dashboard_docs (col, id, data)
VALUES ('days', 'schema-smoke-test', '{"ok":true}'::jsonb);
DELETE FROM aop_dashboard_docs WHERE col = 'days' AND id = 'schema-smoke-test';

-- Verify the month-start constraint rejects non-first-of-month dates.
DO $$
BEGIN
  BEGIN
    INSERT INTO monthly_performance (month_start) VALUES ('2026-12-02');
    RAISE EXCEPTION 'monthly_start_first constraint did not reject a non-first day';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
END
$$;
