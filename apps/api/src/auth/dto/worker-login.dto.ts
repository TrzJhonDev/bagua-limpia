import { IsString, Matches, MaxLength, MinLength } from "class-validator";

export class WorkerLoginDto {
  @Matches(/^\d{8}$/, { message: "El DNI debe contener exactamente 8 dígitos." })
  dni!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;
}
