import { plainToInstance, Transform, Type } from "class-transformer";
import {
  IsDefined,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";

function trimText(value: unknown) {
  return typeof value === "string" ? value.trim() : value;
}

export class IncidentLocationDto {
  @Type(() => Number)
  @IsNumber({ allowInfinity: false, allowNaN: false })
  @Min(-90)
  @Max(90)
  latitude!: number;

  @Type(() => Number)
  @IsNumber({ allowInfinity: false, allowNaN: false })
  @Min(-180)
  @Max(180)
  longitude!: number;
}

export class CreateIncidentDto {
  @Transform(({ value }) => trimText(value))
  @IsUUID()
  categoryId!: string;

  @Transform(({ value }) => trimText(value))
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  description!: string;

  @Transform(({ value }) => {
    const normalized = trimText(value);
    return normalized === "" ? undefined : normalized;
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  addressReference?: string;

  @Transform(({ value }) => {
    let normalized = value;
    if (typeof value === "string") {
      try {
        normalized = JSON.parse(value);
      } catch {
        return value;
      }
    }
    if (normalized instanceof IncidentLocationDto) return normalized;
    try {
      return plainToInstance(IncidentLocationDto, normalized);
    } catch {
      return normalized;
    }
  })
  @IsDefined()
  @ValidateNested()
  @Type(() => IncidentLocationDto)
  location!: IncidentLocationDto;
}
