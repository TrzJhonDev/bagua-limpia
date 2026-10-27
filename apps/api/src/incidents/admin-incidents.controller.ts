import { Body, Controller, Get, Param, Patch, Query, Req, UnauthorizedException, UseGuards } from "@nestjs/common";
import { UserRole } from "../generated/prisma/client";
import { Roles } from "../auth/decorators/roles.decorator";
import { RolesGuard } from "../auth/guards/roles.guard";
import { WorkerSessionGuard } from "../auth/guards/worker-session.guard";
import type { AuthenticatedRequest } from "../auth/types/auth.types";
import { ListAdminIncidentsQueryDto, UpdateIncidentStatusDto } from "./dto/manage-incident.dto";
import { CitizenOriginGuard } from "./guards/citizen-origin.guard";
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

  @Get(":code")
  async detail(@Param("code") code: string) {
    const result = await this.incidents.getAdminIncident(code);
    return this.decorateLocation(result);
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
}
