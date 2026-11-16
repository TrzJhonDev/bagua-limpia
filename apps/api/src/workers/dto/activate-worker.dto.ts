import { Transform } from "class-transformer";
import { IsString, Matches, MaxLength } from "class-validator";
import { AcceptDocumentsDto } from "../../legal/dto/accepted-documents.dto";

export class ActivateWorkerDto extends AcceptDocumentsDto {
  @Transform(({ value }) => typeof value === "string" ? value.trim() : value)
  @Matches(/^\d{8}$/, { message: "El DNI debe tener exactamente 8 dígitos." })
  dni!: string;

  // El formato se comprueba en el servicio para responder siempre el mismo mensaje genérico.
  @IsString()
  @MaxLength(40)
  code!: string;

  // Las reglas de la contraseña están en worker-password-policy.ts.
  @IsString()
  @MaxLength(200)
  password!: string;
}
