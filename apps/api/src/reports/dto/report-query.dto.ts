import { Transform } from "class-transformer";
import { IsBoolean, IsOptional, IsUUID, Matches } from "class-validator";

function trimOptional(value: unknown) {
  if (typeof value !== "string") return value;
  const normalized = value.trim();
  return normalized === "" ? undefined : normalized;
}

const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;

export class ReportQueryDto {
  @Transform(({ value }) => trimOptional(value))
  @IsOptional()
  @Matches(CALENDAR_DATE, { message: "La fecha inicial debe tener el formato AAAA-MM-DD." })
  from?: string;

  @Transform(({ value }) => trimOptional(value))
  @IsOptional()
  @Matches(CALENDAR_DATE, { message: "La fecha final debe tener el formato AAAA-MM-DD." })
  to?: string;

  @Transform(({ value }) => trimOptional(value))
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  // Sin indicarlo: se incluyen los datos de prueba solo fuera de producción.
  @Transform(({ value }) => (value === "true" || value === true ? true : value === "false" || value === false ? false : value))
  @IsOptional()
  @IsBoolean({ message: "La opción de datos de prueba debe ser «true» o «false»." })
  includeTestData?: boolean;
}
