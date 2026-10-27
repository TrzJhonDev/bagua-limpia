import { BadRequestException, Body, Controller, Get, Headers, Param, Post, Query, Req, Res, StreamableFile, UnauthorizedException, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { isUUID } from "class-validator";
import { CitizenSessionGuard } from "../auth/guards/citizen-session.guard";
import type { AuthenticatedRequest } from "../auth/types/auth.types";
import { CreateIncidentDto } from "./dto/create-incident.dto";
import { CitizenOriginGuard } from "./guards/citizen-origin.guard";
import { IncidentsService } from "./incidents.service";
import { MAX_INCIDENT_PHOTO_BYTES, type UploadedIncidentPhoto } from "./incident-photo";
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

  @Get(":code/photo")
  async getOwnPhoto(@Param("code") code: string, @Req() request: AuthenticatedRequest, @Res({ passthrough: true }) response: Response) {
    this.requireCitizen(request);
    const photo = await this.incidents.getCitizenIncidentPhoto(request.auth.id, code);
    this.setPrivatePhotoHeaders(response, photo.mediaType, photo.buffer.length);
    return new StreamableFile(photo.buffer);
  }

  @Post()
  @UseGuards(CitizenOriginGuard)
  @UseInterceptors(FileInterceptor("photo", { limits: { files: 1, fileSize: MAX_INCIDENT_PHOTO_BYTES } }))
  async create(@Body() input: CreateIncidentDto, @Headers("idempotency-key") idempotencyKey: string | undefined, @Req() request: AuthenticatedRequest, @UploadedFile() photo?: UploadedIncidentPhoto) {
    if (!idempotencyKey || !isUUID(idempotencyKey, "4")) {
      throw new BadRequestException("Se requiere un encabezado Idempotency-Key con formato UUID v4.");
    }
    if (request.auth.kind !== "citizen") {
      throw new UnauthorizedException("Se requiere una sesión ciudadana válida.");
    }
    return this.incidents.create(request.auth.id, idempotencyKey, input, photo);
  }

  private requireCitizen(request: AuthenticatedRequest) {
    if (request.auth.kind !== "citizen") {
      throw new UnauthorizedException("Se requiere una sesión ciudadana válida.");
    }
  }

  private setPrivatePhotoHeaders(response: Response, mediaType: string, byteSize: number) {
    response.set({
      "Cache-Control": "private, no-store",
      "Content-Disposition": "inline",
      "Content-Length": String(byteSize),
      "Content-Type": mediaType,
      "X-Content-Type-Options": "nosniff",
    });
  }
}
