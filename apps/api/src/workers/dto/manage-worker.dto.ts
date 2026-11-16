import { Transform } from "class-transformer";
import { IsBoolean, IsEnum, IsOptional, IsString, Matches, MaxLength, MinLength } from "class-validator";
import { UserRole } from "../../generated/prisma/client";

const trim = ({ value }: { value: unknown }) => typeof value === "string" ? value.trim() : value;

export class LookupWorkerDto {
  @Transform(trim)
  @Matches(/^\d{8}$/, { message: "El DNI debe tener exactamente 8 dígitos." })
  dni!: string;
}

export class InviteWorkerDto extends LookupWorkerDto {
  @IsEnum(UserRole)
  role!: UserRole;

  // Solo se usa cuando el servicio de validación no puede confirmar el nombre; si lo confirma, se ignora.
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  fullName?: string;
}

export class UpdateWorkerDto {
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
