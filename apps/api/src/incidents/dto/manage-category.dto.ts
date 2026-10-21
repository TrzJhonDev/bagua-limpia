import { Transform } from "class-transformer";
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from "class-validator";

function trimText(value: unknown) {
  return typeof value === "string" ? value.trim() : value;
}

export class CreateCategoryDto {
  @Transform(({ value }) => trimText(value))
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @Transform(({ value }) => {
    const normalized = trimText(value);
    return normalized === "" ? undefined : normalized;
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;
}

export class UpdateCategoryDto {
  @Transform(({ value }) => trimText(value))
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name?: string;

  @Transform(({ value }) => {
    const normalized = trimText(value);
    return normalized === "" ? null : normalized;
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
