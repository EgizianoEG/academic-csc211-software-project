-- Creates the initial PostgreSQL schema for authentication and finance data, with constraints and indexes supporting integrity and owner-scoped queries.

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  user_id UUID PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  currency VARCHAR(3) NOT NULL,
  terms_accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
  session_id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  csrf_token TEXT NOT NULL,
  last_accessed_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS reset_otps (
  otp_id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  is_used BOOLEAN NOT NULL DEFAULT FALSE,
  wrong_attempts INTEGER NOT NULL DEFAULT 0 CHECK (wrong_attempts >= 0)
);

CREATE INDEX IF NOT EXISTS idx_reset_otps_user_active
  ON reset_otps (user_id, is_used, expires_at);

CREATE TABLE IF NOT EXISTS login_attempts (
  ip_address TEXT PRIMARY KEY,
  failed_count INTEGER NOT NULL DEFAULT 0 CHECK (failed_count >= 0),
  blocked_until TIMESTAMPTZ NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS accounts (
  account_id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  name VARCHAR(50) NOT NULL,
  type VARCHAR(16) NOT NULL CHECK (type IN ('CASH', 'BANK', 'CARD', 'SAVINGS')),
  opening_balance BIGINT NOT NULL DEFAULT 0,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Account names are unique within a user regardless of letter case.
CREATE UNIQUE INDEX IF NOT EXISTS uq_accounts_user_lower_name
  ON accounts (user_id, LOWER(name));
CREATE INDEX IF NOT EXISTS idx_accounts_user_id ON accounts (user_id);

CREATE TABLE IF NOT EXISTS categories (
  category_id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  name VARCHAR(50) NOT NULL,
  type VARCHAR(16) NOT NULL CHECK (type IN ('INCOME', 'EXPENSE')),
  is_predefined BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Income and expense categories have separate namespaces for case-insensitive names.
CREATE UNIQUE INDEX IF NOT EXISTS uq_categories_user_type_lower_name
  ON categories (user_id, type, LOWER(name));
CREATE INDEX IF NOT EXISTS idx_categories_user_id ON categories (user_id);

CREATE TABLE IF NOT EXISTS records (
  record_id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
  destination_account_id UUID NULL REFERENCES accounts(account_id) ON DELETE RESTRICT,
  category_id UUID NULL REFERENCES categories(category_id) ON DELETE RESTRICT,
  type VARCHAR(16) NOT NULL CHECK (type IN ('INCOME', 'EXPENSE', 'TRANSFER')),
  record_date DATE NOT NULL,
  amount BIGINT NOT NULL CHECK (amount > 0),
  note VARCHAR(255) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Transfers require two distinct accounts; income and expenses require a category.
  CONSTRAINT chk_record_type_links CHECK (
    (type = 'TRANSFER' AND destination_account_id IS NOT NULL AND destination_account_id <> account_id AND category_id IS NULL)
    OR (type IN ('INCOME', 'EXPENSE') AND destination_account_id IS NULL AND category_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_records_user_date
  ON records (user_id, record_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_records_account ON records (user_id, account_id);
CREATE INDEX IF NOT EXISTS idx_records_dest_account ON records (user_id, destination_account_id);
CREATE INDEX IF NOT EXISTS idx_records_category ON records (user_id, category_id);

CREATE TABLE IF NOT EXISTS budgets (
  budget_id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  category_id UUID NOT NULL UNIQUE REFERENCES categories(category_id) ON DELETE RESTRICT,
  monthly_amount BIGINT NOT NULL CHECK (monthly_amount > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_budgets_user_id ON budgets (user_id);
