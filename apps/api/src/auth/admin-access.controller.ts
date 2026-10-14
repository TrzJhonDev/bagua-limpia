import { Controller, Get, Req, UseGuards } from "@nestjs/common";
import { UserRole } from "../generated/prisma/client";
import { Roles } from "./decorators/roles.decorator";
import { RolesGuard } from "./guards/roles.guard";
import { WorkerSessionGuard } from "./guards/worker-session.guard";
import type { AuthenticatedRequest } from "./types/auth.types";

@Controller("admin")
@UseGuards(WorkerSessionGuard, RolesGuard)
export class AdminAccessController {
  @Get("access")
  access(@Req() request: AuthenticatedRequest) {
    return { principal: request.auth };
  }

  @Get("configuration/access")
  @Roles(UserRole.ADMIN)
  configurationAccess() {
    return { allowed: true };
  }
}
