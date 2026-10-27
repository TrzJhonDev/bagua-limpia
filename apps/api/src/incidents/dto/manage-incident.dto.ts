import { Transform } from "class-transformer";
import { IsEnum, IsOptional, IsString, IsUUID, MaxLength, MinLength } from "class-validator";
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
