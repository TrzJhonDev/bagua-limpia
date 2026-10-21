import { Controller, Get, UseGuards } from "@nestjs/common";
import { UserRole } from "../generated/prisma/client";
import { Roles } from "../auth/decorators/roles.decorator";
import { RolesGuard } from "../auth/guards/roles.guard";
import { WorkerSessionGuard } from "../auth/guards/worker-session.guard";
import { IncidentsService } from "./incidents.service";

@Controller("admin/incidents")
@UseGuards(WorkerSessionGuard, RolesGuard)
@Roles(UserRole.OPERATOR, UserRole.SUPERVISOR, UserRole.ADMIN)
export class AdminIncidentsController {
  constructor(private readonly incidents: IncidentsService) {}

  @Get("summary")
  summary() {
    return this.incidents.getAdminDashboardSummary();
  }
}
