import { BadRequestException, Body, Controller, Get, Headers, Param, Post, Query, Req, UnauthorizedException, UseGuards } from "@nestjs/common";
import { isUUID } from "class-validator";
import { CitizenSessionGuard } from "../auth/guards/citizen-session.guard";
import type { AuthenticatedRequest } from "../auth/types/auth.types";
import { CreateIncidentDto } from "./dto/create-incident.dto";
import { CitizenOriginGuard } from "./guards/citizen-origin.guard";
import { IncidentsService } from "./incidents.service";
import { LocationService } from "./location.service";

@Controller("citizen/incidents")
@UseGuards(CitizenSessionGuard)
export class IncidentsController {
  constructor(
    private readonly incidents: IncidentsService,
    private readonly locations: LocationService,
  ) {}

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

  @Get("local-sandbox")
  getLocalSandboxAvailability(@Req() request: AuthenticatedRequest) {
    if (request.auth.kind !== "citizen") {
      throw new UnauthorizedException("Se requiere una sesión ciudadana válida.");
    }
    return this.incidents.getLocalSandboxAvailability(request.auth.id);
  }

  @Get("location-config")
  getLocationConfig(@Req() request: AuthenticatedRequest) {
    this.requireCitizen(request);
    return this.locations.getClientConfig();
  }

  @Get("locations/search")
  searchLocations(@Query("q") query: string | undefined, @Req() request: AuthenticatedRequest) {
    this.requireCitizen(request);
    return this.locations.search(query);
  }

  @Get("locations/reverse")
  reverseLocation(
    @Query("latitude") latitude: string | undefined,
    @Query("longitude") longitude: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    this.requireCitizen(request);
    return this.locations.reverse(latitude, longitude);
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
  async create(@Body() input: CreateIncidentDto, @Headers("idempotency-key") idempotencyKey: string | undefined, @Req() request: AuthenticatedRequest) {
    if (!idempotencyKey || !isUUID(idempotencyKey, "4")) {
      throw new BadRequestException("Se requiere un encabezado Idempotency-Key con formato UUID v4.");
    }
    if (request.auth.kind !== "citizen") {
      throw new UnauthorizedException("Se requiere una sesión ciudadana válida.");
    }
    return this.incidents.create(request.auth.id, idempotencyKey, input);
  }

  private requireCitizen(request: AuthenticatedRequest) {
    if (request.auth.kind !== "citizen") {
      throw new UnauthorizedException("Se requiere una sesión ciudadana válida.");
    }
  }
}
