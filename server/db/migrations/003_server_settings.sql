-- Settings kept by the server itself: which database is live, last copy, last backup, email runs.
CREATE TABLE IF NOT EXISTS app_settings (
  key text PRIMARY KEY CHECK (char_length(key) BETWEEN 1 AND 60),
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
