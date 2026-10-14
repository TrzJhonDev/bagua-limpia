import { Matches } from "class-validator";

export class CitizenLoginDto {
  @Matches(/^\d{8}$/, { message: "El DNI debe contener exactamente 8 dígitos." })
  dni!: string;
}
