import { Matches } from "class-validator";

export class CitizenLoginDto {
  @Matches(/^\d{8}$/, { message: "El DNI debe contener exactamente 8 dígitos." })
  dni!: string;

  @Matches(/^\d{6}$/, { message: "El PIN debe tener exactamente 6 números." })
  pin!: string;
}
