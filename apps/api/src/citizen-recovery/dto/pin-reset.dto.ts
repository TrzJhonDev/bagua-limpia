import { Transform } from "class-transformer";
import { Equals, IsString, Matches } from "class-validator";

const trim = ({ value }: { value: unknown }) => typeof value === "string" ? value.trim() : value;

// El personal emite el código solo después de comprobar el DNI físico de la persona, y lo confirma aquí.
export class IssuePinResetDto {
  @Transform(trim)
  @Matches(/^\d{8}$/, { message: "El DNI debe tener exactamente 8 dígitos." })
  dni!: string;

  @Equals(true, { message: "Confirma que verificaste el DNI de la persona antes de generar el código." })
  identityChecked!: boolean;
}

export class RedeemPinResetDto {
  @Transform(trim)
  @Matches(/^\d{8}$/, { message: "El DNI debe contener exactamente 8 dígitos." })
  dni!: string;

  @IsString({ message: "Ingresa el código que te entregó el personal municipal." })
  code!: string;

  // Sin transformar: el PIN se usa exactamente como se escribió. Las reglas de fortaleza están en pin-policy.ts.
  @Matches(/^\d{6}$/, { message: "El PIN debe tener exactamente 6 números." })
  pin!: string;
}
