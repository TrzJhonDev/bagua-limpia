import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";

export enum UserRole {
  OPERATOR = "OPERATOR",
  SUPERVISOR = "SUPERVISOR",
  ADMIN = "ADMIN",
}

export enum IncidentStatus {
  REPORTED = "REPORTED",
  VERIFIED = "VERIFIED",
  IN_PROGRESS = "IN_PROGRESS",
  RESOLVED = "RESOLVED",
  REJECTED = "REJECTED",
  REOPENED = "REOPENED",
}

export enum FeatureMode {
  DISABLED = "DISABLED",
  DESCRIPTIVE = "DESCRIPTIVE",
  PREDICTIVE = "PREDICTIVE",
}

export enum LessonStatus {
  DRAFT = "DRAFT",
  IN_REVIEW = "IN_REVIEW",
  PUBLISHED = "PUBLISHED",
  ARCHIVED = "ARCHIVED",
}

export interface PointGeometry {
  coordinates: [number, number];
  type: "Point";
}

export interface MultiPolygonGeometry {
  coordinates: number[][][][];
  type: "MultiPolygon";
}

@Entity({ name: "roles" })
export class RoleEntity {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "enum", enum: UserRole, enumName: "user_role", unique: true })
  code!: UserRole;

  @Column({ type: "varchar", length: 80 })
  name!: string;
}

@Entity({ name: "workers" })
@Check("CHK_workers_dni", "dni ~ '^[0-9]{8}$'")
export class WorkerEntity {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "char", length: 8, unique: true })
  dni!: string;

  @Column({ name: "full_name", type: "varchar", length: 160 })
  fullName!: string;

  @Column({ name: "password_hash", type: "text" })
  passwordHash!: string;

  @ManyToOne(() => RoleEntity, { nullable: false, onDelete: "RESTRICT" })
  @JoinColumn({ name: "role_id" })
  role!: RoleEntity;

  @Column({ type: "boolean", default: true })
  active!: boolean;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt!: Date;
}

@Entity({ name: "citizens" })
export class CitizenEntity {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "dni_hash", type: "text", unique: true })
  dniHash!: string;

  @CreateDateColumn({ name: "registered_at", type: "timestamptz" })
  registeredAt!: Date;

  @Column({ name: "last_activity_at", type: "timestamptz", nullable: true })
  lastActivityAt!: Date | null;
}

@Entity({ name: "categories" })
export class CategoryEntity {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "varchar", length: 100, unique: true })
  name!: string;

  @Column({ type: "text", nullable: true })
  description!: string | null;

  @Column({ type: "boolean", default: true })
  active!: boolean;
}

@Entity({ name: "sectors" })
export class SectorEntity {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "varchar", length: 120, unique: true })
  name!: string;

  @Column({ type: "geometry", spatialFeatureType: "MultiPolygon", srid: 4326, nullable: true })
  boundary!: MultiPolygonGeometry | null;

  @Column({ type: "boolean", default: true })
  active!: boolean;

  @Column({ name: "is_synthetic", type: "boolean", default: false })
  isSynthetic!: boolean;
}

@Entity({ name: "incidents" })
@Index("incidents_status_created_idx", ["status", "createdAt"])
export class IncidentEntity {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "public_code", type: "varchar", length: 30, unique: true })
  publicCode!: string;

  @ManyToOne(() => CitizenEntity, { nullable: true, onDelete: "SET NULL" })
  @JoinColumn({ name: "citizen_id" })
  citizen!: CitizenEntity | null;

  @ManyToOne(() => CategoryEntity, { nullable: false, onDelete: "RESTRICT" })
  @JoinColumn({ name: "category_id" })
  category!: CategoryEntity;

  @ManyToOne(() => SectorEntity, { nullable: true, onDelete: "SET NULL" })
  @JoinColumn({ name: "sector_id" })
  sector!: SectorEntity | null;

  @Column({ type: "text" })
  description!: string;

  @Column({ type: "enum", enum: IncidentStatus, enumName: "incident_status", default: IncidentStatus.REPORTED })
  status!: IncidentStatus;

  @Index("incidents_location_gix", { spatial: true })
  @Column({ type: "geometry", spatialFeatureType: "Point", srid: 4326 })
  location!: PointGeometry;

  @Column({ name: "address_reference", type: "varchar", length: 300, nullable: true })
  addressReference!: string | null;

  @Column({ name: "is_synthetic", type: "boolean", default: false })
  isSynthetic!: boolean;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt!: Date;
}

@Entity({ name: "evidence" })
export class EvidenceEntity {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @ManyToOne(() => IncidentEntity, { nullable: false, onDelete: "CASCADE" })
  @JoinColumn({ name: "incident_id" })
  incident!: IncidentEntity;

  @Column({ name: "object_key", type: "text" })
  objectKey!: string;

  @Column({ name: "media_type", type: "varchar", length: 100 })
  mediaType!: string;

  @Column({ name: "byte_size", type: "bigint" })
  byteSize!: string;

  @Column({ type: "char", length: 64 })
  sha256!: string;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt!: Date;
}

@Entity({ name: "incident_history" })
export class IncidentHistoryEntity {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @ManyToOne(() => IncidentEntity, { nullable: false, onDelete: "CASCADE" })
  @JoinColumn({ name: "incident_id" })
  incident!: IncidentEntity;

  @Column({ name: "previous_status", type: "enum", enum: IncidentStatus, enumName: "incident_status", nullable: true })
  previousStatus!: IncidentStatus | null;

  @Column({ name: "new_status", type: "enum", enum: IncidentStatus, enumName: "incident_status" })
  newStatus!: IncidentStatus;

  @ManyToOne(() => WorkerEntity, { nullable: true, onDelete: "SET NULL" })
  @JoinColumn({ name: "worker_id" })
  worker!: WorkerEntity | null;

  @Column({ type: "text", nullable: true })
  observation!: string | null;

  @Column({ name: "is_public", type: "boolean", default: false })
  isPublic!: boolean;

  @CreateDateColumn({ name: "changed_at", type: "timestamptz" })
  changedAt!: Date;
}

@Entity({ name: "incident_assignments" })
@Index("incident_assignments_incident_active_idx", ["incident", "active"])
export class IncidentAssignmentEntity {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @ManyToOne(() => IncidentEntity, { nullable: false, onDelete: "CASCADE" })
  @JoinColumn({ name: "incident_id" })
  incident!: IncidentEntity;

  @ManyToOne(() => WorkerEntity, { nullable: false, onDelete: "RESTRICT" })
  @JoinColumn({ name: "worker_id" })
  worker!: WorkerEntity;

  @ManyToOne(() => WorkerEntity, { nullable: false, onDelete: "RESTRICT" })
  @JoinColumn({ name: "assigned_by" })
  assignedBy!: WorkerEntity;

  @Column({ type: "boolean", default: true })
  active!: boolean;

  @CreateDateColumn({ name: "assigned_at", type: "timestamptz" })
  assignedAt!: Date;

  @Column({ name: "unassigned_at", type: "timestamptz", nullable: true })
  unassignedAt!: Date | null;
}

@Entity({ name: "interventions" })
export class InterventionEntity {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @ManyToOne(() => IncidentEntity, { nullable: false, onDelete: "RESTRICT" })
  @JoinColumn({ name: "incident_id" })
  incident!: IncidentEntity;

  @ManyToOne(() => WorkerEntity, { nullable: true, onDelete: "SET NULL" })
  @JoinColumn({ name: "worker_id" })
  worker!: WorkerEntity | null;

  @Column({ type: "text" })
  action!: string;

  @Column({ type: "varchar", length: 40 })
  result!: string;

  @Column({ name: "performed_at", type: "timestamptz" })
  performedAt!: Date;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt!: Date;
}

@Entity({ name: "lessons_learned" })
export class LessonLearnedEntity {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @ManyToOne(() => InterventionEntity, { nullable: false, onDelete: "RESTRICT" })
  @JoinColumn({ name: "intervention_id" })
  intervention!: InterventionEntity;

  @Column({ type: "text" })
  content!: string;

  @Column({ type: "varchar", length: 30, default: LessonStatus.DRAFT })
  status!: LessonStatus;

  @ManyToOne(() => WorkerEntity, { nullable: true, onDelete: "SET NULL" })
  @JoinColumn({ name: "responsible_id" })
  responsible!: WorkerEntity | null;

  @Column({ name: "review_date", type: "date", nullable: true })
  reviewDate!: string | null;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt!: Date;
}

@Entity({ name: "model_versions" })
export class ModelVersionEntity {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "varchar", length: 80, unique: true })
  version!: string;

  @Column({ type: "varchar", length: 120 })
  algorithm!: string;

  @Column({ name: "training_period", type: "tstzrange" })
  trainingPeriod!: string;

  @Column({ type: "jsonb" })
  metrics!: Record<string, unknown>;

  @ManyToOne(() => WorkerEntity, { nullable: true, onDelete: "SET NULL" })
  @JoinColumn({ name: "approved_by" })
  approvedBy!: WorkerEntity | null;

  @Column({ name: "approved_at", type: "timestamptz", nullable: true })
  approvedAt!: Date | null;

  @Column({ type: "boolean", default: false })
  active!: boolean;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt!: Date;
}

@Entity({ name: "predictions" })
export class PredictionEntity {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @ManyToOne(() => SectorEntity, { nullable: false, onDelete: "RESTRICT" })
  @JoinColumn({ name: "sector_id" })
  sector!: SectorEntity;

  @Column({ name: "target_period", type: "daterange" })
  targetPeriod!: string;

  @Column({ type: "numeric", precision: 6, scale: 5 })
  probability!: string;

  @Column({ name: "risk_level", type: "varchar", length: 20 })
  riskLevel!: string;

  @ManyToOne(() => ModelVersionEntity, { nullable: false, onDelete: "RESTRICT" })
  @JoinColumn({ name: "model_version_id" })
  modelVersion!: ModelVersionEntity;

  @Column({ name: "data_quality", type: "jsonb", default: () => "'{}'::jsonb" })
  dataQuality!: Record<string, unknown>;

  @Column({ name: "associated_factors", type: "jsonb", default: () => "'[]'::jsonb" })
  associatedFactors!: unknown[];

  @CreateDateColumn({ name: "generated_at", type: "timestamptz" })
  generatedAt!: Date;
}

@Entity({ name: "system_features" })
export class SystemFeatureEntity {
  @PrimaryColumn({ name: "feature_key", type: "varchar", length: 80 })
  featureKey!: string;

  @Column({ type: "enum", enum: FeatureMode, enumName: "feature_mode", default: FeatureMode.DISABLED })
  mode!: FeatureMode;

  @Column({ name: "institution_approved", type: "boolean", default: false })
  institutionApproved!: boolean;

  @ManyToOne(() => WorkerEntity, { nullable: true, onDelete: "SET NULL" })
  @JoinColumn({ name: "approved_by" })
  approvedBy!: WorkerEntity | null;

  @ManyToOne(() => WorkerEntity, { nullable: true, onDelete: "SET NULL" })
  @JoinColumn({ name: "changed_by" })
  changedBy!: WorkerEntity | null;

  @Column({ name: "change_reason", type: "text", nullable: true })
  changeReason!: string | null;

  @UpdateDateColumn({ name: "changed_at", type: "timestamptz" })
  changedAt!: Date;
}

@Entity({ name: "audit_events" })
@Index("audit_events_occurred_idx", ["occurredAt"])
export class AuditEventEntity {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @ManyToOne(() => WorkerEntity, { nullable: true, onDelete: "SET NULL" })
  @JoinColumn({ name: "actor_id" })
  actor!: WorkerEntity | null;

  @Column({ name: "event_type", type: "varchar", length: 100 })
  eventType!: string;

  @Column({ name: "object_type", type: "varchar", length: 100 })
  objectType!: string;

  @Column({ name: "object_id", type: "text", nullable: true })
  objectId!: string | null;

  @Column({ type: "jsonb", default: () => "'{}'::jsonb" })
  metadata!: Record<string, unknown>;

  @CreateDateColumn({ name: "occurred_at", type: "timestamptz" })
  occurredAt!: Date;
}

export const entities = [
  RoleEntity,
  WorkerEntity,
  CitizenEntity,
  CategoryEntity,
  SectorEntity,
  IncidentEntity,
  EvidenceEntity,
  IncidentHistoryEntity,
  IncidentAssignmentEntity,
  InterventionEntity,
  LessonLearnedEntity,
  ModelVersionEntity,
  PredictionEntity,
  SystemFeatureEntity,
  AuditEventEntity,
];
