-- WorldLink local PostgreSQL schema.
-- This migration is additive and intended for a NEW local database.
-- It does not connect to or modify any Supabase project.
-- Source UUIDs should be preserved when importing existing records.

BEGIN;

CREATE TABLE IF NOT EXISTS app_users (
  id uuid PRIMARY KEY,
  email text NOT NULL,
  display_name text,
  password_hash text,
  is_active boolean NOT NULL DEFAULT true,
  must_reset_password boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT app_users_email_lower CHECK (email = lower(email))
);

CREATE UNIQUE INDEX IF NOT EXISTS app_users_email_uq ON app_users (lower(email));

CREATE TABLE IF NOT EXISTS worldlink_admins (
  user_id uuid PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  email text NOT NULL,
  role text NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'super_admin')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS daily_branch_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_date date NOT NULL DEFAULT current_date,
  region text NOT NULL DEFAULT 'Region 7',
  unit_code text NOT NULL DEFAULT 'NBU-6',
  branch_name text,
  metrics jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metrics) = 'object'),
  notes text,
  created_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS monthly_performance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  month_start date NOT NULL,
  region text NOT NULL DEFAULT 'Region 7',
  unit_code text NOT NULL DEFAULT 'NBU-6',
  branch_name text,
  metrics jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metrics) = 'object'),
  notes text,
  created_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT monthly_start_first CHECK (extract(day FROM month_start) = 1)
);

CREATE TABLE IF NOT EXISTS aop_dashboard_docs (
  col text NOT NULL CHECK (col IN ('days', 'months', 'kpis', 'logs', 'sites')),
  id text NOT NULL CHECK (char_length(id) BETWEEN 1 AND 60),
  data jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(data) = 'object'),
  updated_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (col, id)
);

CREATE TABLE IF NOT EXISTS aop_dashboard_members (
  email text PRIMARY KEY CHECK (email = lower(email) AND email LIKE '%@%'),
  name text,
  role text NOT NULL CHECK (role IN ('editor', 'technical', 'viewer')),
  added_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  added_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS aop_public_glance (
  id text PRIMARY KEY,
  data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS daily_reports_date_idx
  ON daily_branch_reports (report_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS monthly_reports_date_idx
  ON monthly_performance (month_start DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS aop_docs_updated_idx
  ON aop_dashboard_docs (updated_at DESC);
CREATE INDEX IF NOT EXISTS aop_docs_data_gin_idx
  ON aop_dashboard_docs USING gin (data);

COMMIT;
