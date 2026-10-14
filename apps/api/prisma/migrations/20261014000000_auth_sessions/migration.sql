BEGIN;

CREATE TYPE principal_type AS ENUM ('CITIZEN', 'WORKER');
CREATE TYPE auth_scope AS ENUM ('CITIZEN', 'WORKER');

ALTER TABLE workers DROP CONSTRAINT IF EXISTS workers_dni_check;
ALTER TABLE workers RENAME COLUMN dni TO dni_hash;
ALTER TABLE workers ALTER COLUMN dni_hash TYPE char(64);

CREATE TABLE auth_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash char(64) UNIQUE NOT NULL,
  principal_type principal_type NOT NULL,
  citizen_id uuid REFERENCES citizens(id) ON DELETE CASCADE,
  worker_id uuid REFERENCES workers(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT auth_sessions_exactly_one_principal CHECK (
    (principal_type = 'CITIZEN' AND citizen_id IS NOT NULL AND worker_id IS NULL)
    OR
    (principal_type = 'WORKER' AND worker_id IS NOT NULL AND citizen_id IS NULL)
  )
);

CREATE INDEX auth_sessions_expires_idx ON auth_sessions(expires_at);
CREATE INDEX auth_sessions_citizen_revoked_idx ON auth_sessions(citizen_id, revoked_at);
CREATE INDEX auth_sessions_worker_revoked_idx ON auth_sessions(worker_id, revoked_at);

CREATE TABLE auth_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope auth_scope NOT NULL,
  identifier_hash char(64) NOT NULL,
  ip_hash char(64) NOT NULL,
  successful boolean NOT NULL,
  attempted_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX auth_attempts_scope_identifier_idx
  ON auth_attempts(scope, identifier_hash, attempted_at DESC);
CREATE INDEX auth_attempts_ip_idx
  ON auth_attempts(ip_hash, attempted_at DESC);

COMMIT;
