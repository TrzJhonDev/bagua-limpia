import type { MigrationInterface, QueryRunner } from "typeorm";

const initialSchema = String.raw`
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE user_role AS ENUM ('OPERATOR', 'SUPERVISOR', 'ADMIN');
CREATE TYPE incident_status AS ENUM ('REPORTED', 'VERIFIED', 'IN_PROGRESS', 'RESOLVED', 'REJECTED', 'REOPENED');
CREATE TYPE feature_mode AS ENUM ('DISABLED', 'DESCRIPTIVE', 'PREDICTIVE');

CREATE TABLE roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code user_role UNIQUE NOT NULL,
  name varchar(80) NOT NULL
);

CREATE TABLE workers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dni char(8) UNIQUE NOT NULL CHECK (dni ~ '^[0-9]{8}$'),
  full_name varchar(160) NOT NULL,
  password_hash text NOT NULL,
  role_id uuid NOT NULL REFERENCES roles(id),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE citizens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dni_hash text UNIQUE NOT NULL,
  registered_at timestamptz NOT NULL DEFAULT now(),
  last_activity_at timestamptz
);

CREATE TABLE categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(100) UNIQUE NOT NULL,
  description text,
  active boolean NOT NULL DEFAULT true
);

CREATE TABLE sectors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(120) UNIQUE NOT NULL,
  boundary geometry(MultiPolygon, 4326),
  active boolean NOT NULL DEFAULT true,
  is_synthetic boolean NOT NULL DEFAULT false
);

CREATE TABLE incidents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_code varchar(30) UNIQUE NOT NULL,
  citizen_id uuid REFERENCES citizens(id) ON DELETE SET NULL,
  category_id uuid NOT NULL REFERENCES categories(id),
  sector_id uuid REFERENCES sectors(id) ON DELETE SET NULL,
  description text NOT NULL CHECK (char_length(description) BETWEEN 10 AND 2000),
  status incident_status NOT NULL DEFAULT 'REPORTED',
  location geometry(Point, 4326) NOT NULL,
  address_reference varchar(300),
  is_synthetic boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX incidents_location_gix ON incidents USING gist(location);
CREATE INDEX incidents_status_created_idx ON incidents(status, created_at DESC);

CREATE TABLE evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id uuid NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  object_key text NOT NULL,
  media_type varchar(100) NOT NULL,
  byte_size bigint NOT NULL CHECK (byte_size > 0),
  sha256 char(64) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE incident_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id uuid NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  previous_status incident_status,
  new_status incident_status NOT NULL,
  worker_id uuid REFERENCES workers(id) ON DELETE SET NULL,
  observation text,
  is_public boolean NOT NULL DEFAULT false,
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE incident_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id uuid NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  worker_id uuid NOT NULL REFERENCES workers(id),
  assigned_by uuid NOT NULL REFERENCES workers(id),
  active boolean NOT NULL DEFAULT true,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  unassigned_at timestamptz
);

CREATE INDEX incident_assignments_incident_active_idx ON incident_assignments(incident_id, active);
CREATE UNIQUE INDEX incident_assignments_one_active_idx ON incident_assignments(incident_id) WHERE active = true;

CREATE TABLE interventions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id uuid NOT NULL REFERENCES incidents(id),
  worker_id uuid REFERENCES workers(id) ON DELETE SET NULL,
  action text NOT NULL,
  result varchar(40) NOT NULL,
  performed_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE lessons_learned (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  intervention_id uuid NOT NULL REFERENCES interventions(id),
  content text NOT NULL,
  status varchar(30) NOT NULL DEFAULT 'DRAFT',
  responsible_id uuid REFERENCES workers(id) ON DELETE SET NULL,
  review_date date,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE model_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version varchar(80) UNIQUE NOT NULL,
  algorithm varchar(120) NOT NULL,
  training_period tstzrange NOT NULL,
  metrics jsonb NOT NULL,
  approved_by uuid REFERENCES workers(id) ON DELETE SET NULL,
  approved_at timestamptz,
  active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE predictions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sector_id uuid NOT NULL REFERENCES sectors(id),
  target_period daterange NOT NULL,
  probability numeric(6,5) NOT NULL CHECK (probability BETWEEN 0 AND 1),
  risk_level varchar(20) NOT NULL,
  model_version_id uuid NOT NULL REFERENCES model_versions(id),
  data_quality jsonb NOT NULL DEFAULT '{}'::jsonb,
  associated_factors jsonb NOT NULL DEFAULT '[]'::jsonb,
  generated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE system_features (
  feature_key varchar(80) PRIMARY KEY,
  mode feature_mode NOT NULL DEFAULT 'DISABLED',
  institution_approved boolean NOT NULL DEFAULT false,
  approved_by uuid REFERENCES workers(id) ON DELETE SET NULL,
  changed_by uuid REFERENCES workers(id) ON DELETE SET NULL,
  change_reason text,
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES workers(id) ON DELETE SET NULL,
  event_type varchar(100) NOT NULL,
  object_type varchar(100) NOT NULL,
  object_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX audit_events_occurred_idx ON audit_events(occurred_at DESC);

INSERT INTO roles(code, name) VALUES
  ('OPERATOR', 'Operador municipal'),
  ('SUPERVISOR', 'Supervisor'),
  ('ADMIN', 'Administrador');

INSERT INTO categories(name, description) VALUES
  ('Acumulación de residuos', 'Residuos acumulados en la vía o espacio público.'),
  ('Contenedor lleno', 'Contenedor que alcanzó o superó su capacidad.'),
  ('Residuos en la vía pública', 'Residuos dispersos que dificultan el tránsito o afectan el entorno.'),
  ('Otro problema de limpieza', 'Incidencia de limpieza que no corresponde a las categorías anteriores.');

INSERT INTO system_features(feature_key, mode, institution_approved, change_reason)
VALUES ('prediction', 'DISABLED', false, 'Desactivado por defecto hasta contar con autorización institucional y un modelo aprobado.');
`;

export class InitialSchema1760000000000 implements MigrationInterface {
  name = "InitialSchema1760000000000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(initialSchema);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(String.raw`
      DROP TABLE IF EXISTS audit_events;
      DROP TABLE IF EXISTS system_features;
      DROP TABLE IF EXISTS predictions;
      DROP TABLE IF EXISTS model_versions;
      DROP TABLE IF EXISTS lessons_learned;
      DROP TABLE IF EXISTS interventions;
      DROP TABLE IF EXISTS incident_assignments;
      DROP TABLE IF EXISTS incident_history;
      DROP TABLE IF EXISTS evidence;
      DROP TABLE IF EXISTS incidents;
      DROP TABLE IF EXISTS sectors;
      DROP TABLE IF EXISTS categories;
      DROP TABLE IF EXISTS citizens;
      DROP TABLE IF EXISTS workers;
      DROP TABLE IF EXISTS roles;
      DROP TYPE IF EXISTS feature_mode;
      DROP TYPE IF EXISTS incident_status;
      DROP TYPE IF EXISTS user_role;
    `);
  }
}
