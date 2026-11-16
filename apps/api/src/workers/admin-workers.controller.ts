import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req, UnauthorizedException, UseGuards } from "@nestjs/common";
import { UserRole } from "../generated/prisma/client";
import { Roles } from "../auth/decorators/roles.decorator";
import { RolesGuard } from "../auth/guards/roles.guard";
import { WorkerSessionGuard } from "../auth/guards/worker-session.guard";
import type { AuthenticatedRequest } from "../auth/types/auth.types";
import { CitizenOriginGuard } from "../incidents/guards/citizen-origin.guard";
import { InviteWorkerDto, LookupWorkerDto, UpdateWorkerDto } from "./dto/manage-worker.dto";
import { WorkersService } from "./workers.service";

@Controller("admin/workers")
@UseGuards(WorkerSessionGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminWorkersController {
  constructor(private readonly workers: WorkersService) {}

  @Get()
  list() {
    return this.workers.list();
  }

  // Vista previa del nombre asociado a un DNI, para confirmar a quién se invita.
  @Post("lookup")
  @UseGuards(CitizenOriginGuard)
  lookup(@Body() input: LookupWorkerDto, @Req() request: AuthenticatedRequest) {
    return this.workers.lookup(this.actorId(request), input.dni);
  }

  // Invita a una persona: crea la cuenta inactiva y devuelve un código de activación (se muestra una sola vez).
  @Post()
  @UseGuards(CitizenOriginGuard)
  invite(@Body() input: InviteWorkerDto, @Req() request: AuthenticatedRequest) {
    return this.workers.invite(this.actorId(request), input);
  }

  @Patch(":id")
  @UseGuards(CitizenOriginGuard)
  update(@Param("id", new ParseUUIDPipe()) id: string, @Body() input: UpdateWorkerDto, @Req() request: AuthenticatedRequest) {
    return this.workers.update(this.actorId(request), id, input);
  }

  @Post(":id/invitation")
  @UseGuards(CitizenOriginGuard)
  reissue(@Param("id", new ParseUUIDPipe()) id: string, @Req() request: AuthenticatedRequest) {
    return this.workers.reissueInvitation(this.actorId(request), id);
  }

  private actorId(request: AuthenticatedRequest) {
    if (request.auth.kind !== "worker") throw new UnauthorizedException("Se requiere una sesión municipal válida.");
    return request.auth.id;
  }
}
