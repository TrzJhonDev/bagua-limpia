import { Body, Controller, Get, Post, Req, UnauthorizedException, UseGuards } from "@nestjs/common";
import { Transform } from "class-transformer";
import { Matches } from "class-validator";
import { CitizenSessionGuard } from "../auth/guards/citizen-session.guard";
import type { AuthenticatedRequest } from "../auth/types/auth.types";
import { CitizenOriginGuard } from "../incidents/guards/citizen-origin.guard";
import { IdentityVerificationService } from "./identity-verification.service";

const trim = ({ value }: { value: unknown }) => typeof value === "string" ? value.trim() : value;

export class VerifyIdentityDto {
  @Transform(trim)
  @Matches(/^\d{8}$/, { message: "El DNI debe tener exactamente 8 dígitos." })
  dni!: string;

  @Transform(({ value }) => typeof value === "string" ? value.trim().toUpperCase() : value)
  @Matches(/^[0-9A-Z]$/, { message: "El dígito verificador es un solo número o letra." })
  checkDigit!: string;
}

@Controller("auth/citizen/identity")
@UseGuards(CitizenSessionGuard)
export class IdentityController {
  constructor(private readonly identity: IdentityVerificationService) {}

  @Get()
  status(@Req() request: AuthenticatedRequest) {
    return this.identity.getStatus(this.citizenId(request));
  }

  @Post()
  @UseGuards(CitizenOriginGuard)
  verify(@Body() input: VerifyIdentityDto, @Req() request: AuthenticatedRequest) {
    return this.identity.verifyCitizen(this.citizenId(request), input);
  }

  private citizenId(request: AuthenticatedRequest) {
    if (request.auth.kind !== "citizen") throw new UnauthorizedException("Se requiere una sesión ciudadana válida.");
    return request.auth.id;
  }
}
