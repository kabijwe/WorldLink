-- Staff Portal foundation. Additive only; no existing dashboard tables are altered.
-- Employee records and credentials are imported later from a private, gitignored file.

CREATE TABLE IF NOT EXISTS staff_departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS staff_directory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_code text UNIQUE,
  username text NOT NULL UNIQUE CHECK (username = lower(username)),
  full_name text NOT NULL CHECK (char_length(trim(full_name)) BETWEEN 2 AND 160),
  department_id uuid REFERENCES staff_departments(id) ON DELETE RESTRICT,
  job_title text,
  manager_staff_id uuid REFERENCES staff_directory(id) ON DELETE SET NULL,
  work_email text GENERATED ALWAYS AS (username || '@worldlink.com.np') STORED,
  work_phone text,
  office_address text,
  smscast_url text GENERATED ALWAYS AS ('https://smscast.wlink.com.np/profile/' || username) STORED,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','on_leave')),
  is_listed boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS staff_directory_name_idx ON staff_directory (lower(full_name));
CREATE INDEX IF NOT EXISTS staff_directory_department_idx ON staff_directory (department_id, lower(full_name));

CREATE TABLE IF NOT EXISTS staff_phone_numbers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id uuid NOT NULL REFERENCES staff_directory(id) ON DELETE CASCADE,
  phone_number text NOT NULL CHECK (char_length(phone_number) BETWEEN 7 AND 24),
  phone_type text NOT NULL DEFAULT 'work' CHECK (phone_type IN ('work','personal')),
  is_primary boolean NOT NULL DEFAULT false,
  UNIQUE (staff_id, phone_number)
);
CREATE INDEX IF NOT EXISTS staff_phone_lookup_idx ON staff_phone_numbers (phone_number);

CREATE TABLE IF NOT EXISTS staff_portal_accounts (
  user_id uuid PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  staff_id uuid UNIQUE REFERENCES staff_directory(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('admin','manager','staff')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS staff_manager_departments (
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  department_id uuid NOT NULL REFERENCES staff_departments(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, department_id)
);

CREATE TABLE IF NOT EXISTS staff_profiles (
  staff_id uuid PRIMARY KEY REFERENCES staff_directory(id) ON DELETE CASCADE,
  professional_summary text,
  skills jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(skills) = 'array'),
  languages jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(languages) = 'array'),
  projects jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(projects) = 'array'),
  achievements jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(achievements) = 'array'),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS staff_profile_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id uuid NOT NULL REFERENCES staff_directory(id) ON DELETE CASCADE,
  section text NOT NULL CHECK (section IN ('experience','education','training','references')),
  position integer NOT NULL DEFAULT 0,
  content jsonb NOT NULL CHECK (jsonb_typeof(content) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS staff_profile_entries_order_idx
  ON staff_profile_entries (staff_id, section, position);

CREATE TABLE IF NOT EXISTS staff_private_details (
  staff_id uuid PRIMARY KEY REFERENCES staff_directory(id) ON DELETE CASCADE,
  date_of_birth date,
  personal_address text,
  emergency_contact_name text,
  emergency_contact_phone text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS staff_certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id uuid NOT NULL REFERENCES staff_directory(id) ON DELETE CASCADE,
  title text NOT NULL,
  issuer text,
  certificate_number text,
  issued_on date,
  expires_on date,
  status text NOT NULL DEFAULT 'valid' CHECK (status IN ('valid','expiring_soon','expired')),
  created_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS staff_certificates_person_idx
  ON staff_certificates (staff_id, expires_on);

CREATE TABLE IF NOT EXISTS staff_file_objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id uuid NOT NULL REFERENCES staff_directory(id) ON DELETE CASCADE,
  certificate_id uuid REFERENCES staff_certificates(id) ON DELETE CASCADE,
  storage_key text NOT NULL UNIQUE,
  original_name text NOT NULL,
  mime_type text NOT NULL,
  byte_size bigint NOT NULL CHECK (byte_size BETWEEN 1 AND 15728640),
  sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  uploaded_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS staff_report_presets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  name text NOT NULL,
  settings jsonb NOT NULL CHECK (jsonb_typeof(settings) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_user_id, name)
);

CREATE TABLE IF NOT EXISTS staff_password_reset_tokens (
  token_hash text PRIMARY KEY CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS staff_reset_expiry_idx ON staff_password_reset_tokens (expires_at);

CREATE INDEX IF NOT EXISTS staff_certificates_expiry_idx
  ON staff_certificates (expires_on) WHERE expires_on IS NOT NULL;
