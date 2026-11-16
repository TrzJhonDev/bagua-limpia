import { Body, Controller, Get, Post, Req, UnauthorizedException, UseGuards } from "@nestjs/common";
import { CitizenSessionGuard } from "../auth/guards/citizen-session.guard";
import type { AuthenticatedRequest } from "../auth/types/auth.types";
import { CitizenOriginGuard } from "../incidents/guards/citizen-origin.guard";
import { AcceptDocumentsDto } from "./dto/accepted-documents.dto";
import { LegalService } from "./legal.service";

@Controller()
export class LegalController {
  constructor(private readonly legal: LegalService) {}

  // Público: se leen antes de crear la cuenta.
  @Get("legal/citizen")
  documents() {
    return this.legal.getCitizenDocuments();
  }

  // Público: el personal los lee antes de activar su cuenta.
  @Get("legal/staff")
  staffDocuments() {
    return this.legal.getStaffDocuments();
  }

  @Get("citizen/legal")
  @UseGuards(CitizenSessionGuard)
  status(@Req() request: AuthenticatedRequest) {
    return this.legal.getCitizenStatus(this.citizenId(request));
  }

  @Post("citizen/legal/accept")
  @UseGuards(CitizenSessionGuard, CitizenOriginGuard)
  accept(@Body() input: AcceptDocumentsDto, @Req() request: AuthenticatedRequest) {
    return this.legal.recordCitizenAcceptance(this.citizenId(request), input.acceptedDocuments);
  }

  private citizenId(request: AuthenticatedRequest) {
    if (request.auth.kind !== "citizen") throw new UnauthorizedException("Se requiere una sesión ciudadana válida.");
    return request.auth.id;
  }
}
