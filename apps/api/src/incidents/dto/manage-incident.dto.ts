import { Transform } from "class-transformer";
import { ArrayMaxSize, IsArray, IsEnum, IsIn, IsISO8601, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from "class-validator";
import { IncidentStatus } from "../../generated/prisma/client";

function trimOptional(value: unknown) {
  if (typeof value !== "string") return value;
  const normalized = value.trim();
  return normalized === "" ? undefined : normalized;
}

export class ListAdminIncidentsQueryDto {
  @Transform(({ value }) => trimOptional(value))
  @IsOptional()
  @IsEnum(IncidentStatus)
  status?: IncidentStatus;

  @Transform(({ value }) => trimOptional(value))
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @Transform(({ value }) => trimOptional(value))
  @IsOptional()
  @IsString()
  @MaxLength(30)
  search?: string;
}

// Acepta "REPORTED,VERIFIED" o el parámetro repetido; elimina vacíos y duplicados.
function splitStatuses(value: unknown) {
  const raw = Array.isArray(value) ? value.join(",") : value;
  if (typeof raw !== "string") return raw;
  const items = [...new Set(raw.split(",").map((item) => item.trim()).filter(Boolean))];
  return items.length > 0 ? items : undefined;
}

const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;

export class AdminIncidentMapQueryDto {
  @Transform(({ value }) => splitStatuses(value))
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @IsEnum(IncidentStatus, { each: true })
  statuses?: IncidentStatus[];

  @Transform(({ value }) => trimOptional(value))
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @Transform(({ value }) => trimOptional(value))
  @IsOptional()
  @Matches(CALENDAR_DATE, { message: "La fecha inicial debe tener el formato AAAA-MM-DD." })
  from?: string;

  @Transform(({ value }) => trimOptional(value))
  @IsOptional()
  @Matches(CALENDAR_DATE, { message: "La fecha final debe tener el formato AAAA-MM-DD." })
  to?: string;
}

export class AssignIncidentDto {
  @IsUUID()
  workerId!: string;

  @Transform(({ value }) => trimOptional(value))
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export const INTERVENTION_RESULTS = ["COMPLETED", "PARTIAL", "NOT_POSSIBLE"] as const;
export type InterventionResult = (typeof INTERVENTION_RESULTS)[number];

export class RecordInterventionDto {
  @Transform(({ value }) => typeof value === "string" ? value.trim() : value)
  @IsString()
  @MinLength(5)
  @MaxLength(1000)
  action!: string;

  @IsIn(INTERVENTION_RESULTS)
  result!: InterventionResult;

  @Transform(({ value }) => trimOptional(value))
  @IsOptional()
  @IsISO8601({ strict: true })
  performedAt?: string;
}

export class ReturnToOperatorDto {
  @Transform(({ value }) => typeof value === "string" ? value.trim() : value)
  @IsString()
  @MinLength(5, { message: "Explica qué falta corregir (al menos 5 caracteres)." })
  @MaxLength(500)
  observation!: string;
}

export class UpdateIncidentStatusDto {
  @IsEnum(IncidentStatus)
  status!: IncidentStatus;

  @Transform(({ value }) => typeof value === "string" ? value.trim() : value)
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  publicObservation!: string;

  @Transform(({ value }) => trimOptional(value))
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  internalObservation?: string;
}
