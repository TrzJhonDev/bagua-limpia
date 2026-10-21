import { BadRequestException, Body, Controller, Get, Headers, Param, Post, Req, UnauthorizedException, UseGuards } from "@nestjs/common";
import { isUUID } from "class-validator";
import { CitizenSessionGuard } from "../auth/guards/citizen-session.guard";
import type { AuthenticatedRequest } from "../auth/types/auth.types";
import { CreateIncidentDto } from "./dto/create-incident.dto";
import { CitizenOriginGuard } from "./guards/citizen-origin.guard";
import { IncidentsService } from "./incidents.service";

@Controller("citizen/incidents")
@UseGuards(CitizenSessionGuard)
export class IncidentsController {
  constructor(private readonly incidents: IncidentsService) {}

  @Get()
  listOwn(@Req() request: AuthenticatedRequest) {
    if (request.auth.kind !== "citizen") {
      throw new UnauthorizedException("Se requiere una sesión ciudadana válida.");
    }
    return this.incidents.listCitizenIncidents(request.auth.id);
  }

  @Get("categories")
  listActiveCategories() {
    return this.incidents.listActiveCategories();
  }

  @Get(":code")
  getOwn(@Param("code") code: string, @Req() request: AuthenticatedRequest) {
    if (request.auth.kind !== "citizen") {
      throw new UnauthorizedException("Se requiere una sesión ciudadana válida.");
    }
    return this.incidents.getCitizenIncident(request.auth.id, code);
  }

  @Post()
  @UseGuards(CitizenOriginGuard)
  async create(
    @Body() input: CreateIncidentDto,
    @Headers("idempotency-key") idempotencyKey: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    if (!idempotencyKey || !isUUID(idempotencyKey, "4")) {
      throw new BadRequestException("Se requiere un encabezado Idempotency-Key con formato UUID v4.");
    }
    if (request.auth.kind !== "citizen") {
      throw new UnauthorizedException("Se requiere una sesión ciudadana válida.");
    }
    return this.incidents.create(request.auth.id, idempotencyKey, input);
  }
}
