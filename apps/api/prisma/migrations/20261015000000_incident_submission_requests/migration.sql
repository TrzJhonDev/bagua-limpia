BEGIN;

CREATE TABLE incident_submission_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  citizen_id uuid NOT NULL REFERENCES citizens(id) ON DELETE CASCADE,
  idempotency_key_hash char(64) NOT NULL,
  request_fingerprint char(64) NOT NULL,
  incident_id uuid NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  CONSTRAINT incident_submission_requests_citizen_key_unique
    UNIQUE (citizen_id, idempotency_key_hash)
);

CREATE INDEX incident_submission_requests_expires_idx
  ON incident_submission_requests(expires_at);

COMMIT;
