import { Body, Controller, Post, Req, UnauthorizedException, UseGuards } from "@nestjs/common";
import { UserRole } from "../generated/prisma/client";
import { Roles } from "../auth/decorators/roles.decorator";
import { RolesGuard } from "../auth/guards/roles.guard";
import { WorkerSessionGuard } from "../auth/guards/worker-session.guard";
import type { AuthenticatedRequest } from "../auth/types/auth.types";
import { CitizenOriginGuard } from "../incidents/guards/citizen-origin.guard";
import { CitizenPinResetService } from "./citizen-pin-reset.service";
import { IssuePinResetDto } from "./dto/pin-reset.dto";

// Ventanilla: supervisión y administración emiten el código después de comprobar el DNI físico.
@Controller("admin/citizen-pin-resets")
@UseGuards(WorkerSessionGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.SUPERVISOR)
export class AdminCitizenPinResetController {
  constructor(private readonly resets: CitizenPinResetService) {}

  @Post()
  @UseGuards(CitizenOriginGuard)
  issue(@Body() input: IssuePinResetDto, @Req() request: AuthenticatedRequest) {
    if (request.auth.kind !== "worker") throw new UnauthorizedException("Se requiere una sesión municipal válida.");
    return this.resets.issue(request.auth.id, input.dni);
  }
}
