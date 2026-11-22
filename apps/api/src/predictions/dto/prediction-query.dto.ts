import { IsOptional, IsUUID } from "class-validator";

export class PredictionQueryDto {
  // Versión de modelo a mostrar; si no se indica, la activa o, en su defecto, la más reciente.
  @IsOptional()
  @IsUUID()
  modelId?: string;
}
