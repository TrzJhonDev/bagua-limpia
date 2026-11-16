import { Transform } from "class-transformer";
import { Matches } from "class-validator";
import { AcceptDocumentsDto } from "../../legal/dto/accepted-documents.dto";

export class RegisterCitizenDto extends AcceptDocumentsDto {
  @Transform(({ value }) => typeof value === "string" ? value.trim() : value)
  @Matches(/^\d{8}$/, { message: "El DNI debe contener exactamente 8 dígitos." })
  dni!: string;

  @Transform(({ value }) => typeof value === "string" ? value.trim().toUpperCase() : value)
  @Matches(/^[0-9A-Z]$/, { message: "El dígito verificador es un solo número o letra." })
  checkDigit!: string;

  // Sin transformar: el PIN se usa exactamente como se escribió. Las reglas de fortaleza están en pin-policy.ts.
  @Matches(/^\d{6}$/, { message: "El PIN debe tener exactamente 6 números." })
  pin!: string;
}
