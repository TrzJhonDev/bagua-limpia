import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Req, Res, StreamableFile, UnauthorizedException, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { UserRole } from "../generated/prisma/client";
import { Roles } from "../auth/decorators/roles.decorator";
import { RolesGuard } from "../auth/guards/roles.guard";
import { WorkerSessionGuard } from "../auth/guards/worker-session.guard";
import type { AuthenticatedRequest } from "../auth/types/auth.types";
import { AdminIncidentMapQueryDto, AssignIncidentDto, ListAdminIncidentsQueryDto, RecordInterventionDto, ReturnToOperatorDto, UpdateIncidentStatusDto } from "./dto/manage-incident.dto";
import { CreateStaffIncidentDto } from "./dto/create-incident.dto";
import { CitizenOriginGuard } from "./guards/citizen-origin.guard";
import { MAX_INCIDENT_PHOTO_BYTES, type UploadedIncidentPhoto } from "./incident-photo";
import { IncidentsService } from "./incidents.service";
import { LocationService } from "./location.service";

@Controller("admin/incidents")
@UseGuards(WorkerSessionGuard, RolesGuard)
@Roles(UserRole.OPERATOR, UserRole.SUPERVISOR, UserRole.ADMIN)
export class AdminIncidentsController {
  constructor(
    private readonly incidents: IncidentsService,
    private readonly locations: LocationService,
  ) {}

  @Get("summary")
  summary() {
    return this.incidents.getAdminDashboardSummary();
  }

  @Get()
  list(@Query() query: ListAdminIncidentsQueryDto) {
    return this.incidents.listAdminIncidents(query);
  }

  @Get("map")
  async map(@Query() query: AdminIncidentMapQueryDto) {
    const result = await this.incidents.getAdminIncidentMap(query);
    const config = this.locations.getClientConfig();
    return { ...result, map: config.map, serviceArea: config.serviceArea };
  }

  @Get("heatmap")
  async heatmap(@Query() query: AdminIncidentMapQueryDto) {
    const result = await this.incidents.getAdminIncidentHeatmap(query);
    const config = this.locations.getClientConfig();
    return { ...result, map: config.map, serviceArea: config.serviceArea };
  }

  @Get("assignees")
  @Roles(UserRole.SUPERVISOR, UserRole.ADMIN)
  assignees() {
    return this.incidents.listAssignableWorkers();
  }

  @Get("pending-confirmation")
  @Roles(UserRole.SUPERVISOR, UserRole.ADMIN)
  pendingConfirmation() {
    return this.incidents.listPendingConfirmation();
  }

  @Post(":code/start")
  @UseGuards(CitizenOriginGuard)
  async start(@Param("code") code: string, @Req() request: AuthenticatedRequest) {
    const worker = this.requireWorker(request);
    return this.decorateLocation(await this.incidents.startIncident({ id: worker.id, role: worker.role }, code));
  }

  @Post(":code/return")
  @Roles(UserRole.SUPERVISOR, UserRole.ADMIN)
  @UseGuards(CitizenOriginGuard)
  async returnToOperator(@Param("code") code: string, @Body() input: ReturnToOperatorDto, @Req() request: AuthenticatedRequest) {
    const worker = this.requireWorker(request);
    return this.decorateLocation(await this.incidents.returnToOperator(worker.id, code, input));
  }

  @Get("categories")
  activeCategories() {
    return this.incidents.listActiveCategories();
  }

  @Get("mine")
  mine(@Req() request: AuthenticatedRequest) {
    return this.incidents.listMyIncidents(this.requireWorker(request).id);
  }

  // Mismos servicios de ubicación que el portal ciudadano, para el formulario de registro del personal.
  @Get("location-config")
  locationConfig() {
    return this.locations.getClientConfig();
  }

  @Get("locations/search")
  searchLocations(@Query("q") query: string | undefined) {
    return this.locations.search(query);
  }

  @Get("locations/reverse")
  reverseLocation(@Query("latitude") latitude: string | undefined, @Query("longitude") longitude: string | undefined) {
    return this.locations.reverse(latitude, longitude);
  }

  @Post()
  @UseGuards(CitizenOriginGuard)
  @UseInterceptors(FileInterceptor("photo", { limits: { files: 1, fileSize: MAX_INCIDENT_PHOTO_BYTES } }))
  create(@Body() input: CreateStaffIncidentDto, @Req() request: AuthenticatedRequest, @UploadedFile() photo?: UploadedIncidentPhoto) {
    return this.incidents.createByStaff({ id: this.requireWorker(request).id }, input, photo);
  }

  @Get(":code")
  async detail(@Param("code") code: string) {
    const result = await this.incidents.getAdminIncident(code);
    return this.decorateLocation(result);
  }

  @Get(":code/photo")
  async photo(@Param("code") code: string, @Res({ passthrough: true }) response: Response) {
    const photo = await this.incidents.getAdminIncidentPhoto(code);
    response.set({
      "Cache-Control": "private, no-store",
      "Content-Disposition": "inline",
      "Content-Length": String(photo.buffer.length),
      "Content-Type": photo.mediaType,
      "X-Content-Type-Options": "nosniff",
    });
    return new StreamableFile(photo.buffer);
  }

  private async decorateLocation(result: Awaited<ReturnType<IncidentsService["getAdminIncident"]>>) {
    const location = result.incident.location;
    let resolvedAddress = null;
    if (!location.reference && location.mappable) {
      try {
        resolvedAddress = (await this.locations.reverse(location.latitude, location.longitude)).result;
      } catch {
        resolvedAddress = null;
      }
    }
    return {
      incident: {
        ...result.incident,
        location: { ...location, resolvedAddress },
        map: this.locations.getClientConfig().map,
        serviceArea: this.locations.getClientConfig().serviceArea,
      },
    };
  }

  @Patch(":code/status")
  @Roles(UserRole.SUPERVISOR, UserRole.ADMIN)
  @UseGuards(CitizenOriginGuard)
  async updateStatus(
    @Param("code") code: string,
    @Body() input: UpdateIncidentStatusDto,
    @Req() request: AuthenticatedRequest,
  ) {
    if (request.auth.kind !== "worker") {
      throw new UnauthorizedException("Se requiere una sesión municipal válida.");
    }
    const result = await this.incidents.updateAdminIncidentStatus(request.auth.id, code, input);
    return this.decorateLocation(result);
  }

  @Put(":code/assignment")
  @Roles(UserRole.SUPERVISOR, UserRole.ADMIN)
  @UseGuards(CitizenOriginGuard)
  async assign(@Param("code") code: string, @Body() input: AssignIncidentDto, @Req() request: AuthenticatedRequest) {
    const worker = this.requireWorker(request);
    return this.decorateLocation(await this.incidents.assignIncident(worker.id, code, input));
  }

  @Delete(":code/assignment")
  @Roles(UserRole.SUPERVISOR, UserRole.ADMIN)
  @UseGuards(CitizenOriginGuard)
  async unassign(@Param("code") code: string, @Req() request: AuthenticatedRequest) {
    const worker = this.requireWorker(request);
    return this.decorateLocation(await this.incidents.unassignIncident(worker.id, code));
  }

  @Post(":code/interventions")
  @UseGuards(CitizenOriginGuard)
  async recordIntervention(@Param("code") code: string, @Body() input: RecordInterventionDto, @Req() request: AuthenticatedRequest) {
    const worker = this.requireWorker(request);
    return this.decorateLocation(await this.incidents.recordIntervention({ id: worker.id, role: worker.role }, code, input));
  }

  private requireWorker(request: AuthenticatedRequest) {
    if (request.auth.kind !== "worker") {
      throw new UnauthorizedException("Se requiere una sesión municipal válida.");
    }
    return request.auth;
  }
}
