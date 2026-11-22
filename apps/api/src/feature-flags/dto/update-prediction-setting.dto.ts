import { IsBoolean, IsEnum, IsString, MaxLength, MinLength } from "class-validator";
import { FeatureMode } from "../../generated/prisma/client";

export class UpdatePredictionSettingDto {
  @IsEnum(FeatureMode, { message: "El modo debe ser DISABLED, DESCRIPTIVE o PREDICTIVE." })
  mode!: FeatureMode;

  @IsBoolean({ message: "Indica si existe autorización institucional." })
  institutionApproved!: boolean;

  @IsString()
  @MinLength(10, { message: "Escribe el motivo del cambio (al menos 10 caracteres)." })
  @MaxLength(500)
  reason!: string;
}
