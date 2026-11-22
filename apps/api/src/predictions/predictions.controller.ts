import { Controller, Get, Param, ParseUUIDPipe, Post, Query, Req, UnauthorizedException, UseGuards } from "@nestjs/common";
import { UserRole } from "../generated/prisma/client";
import { Roles } from "../auth/decorators/roles.decorator";
import { RolesGuard } from "../auth/guards/roles.guard";
import { WorkerSessionGuard } from "../auth/guards/worker-session.guard";
import type { AuthenticatedRequest } from "../auth/types/auth.types";
import { CitizenOriginGuard } from "../incidents/guards/citizen-origin.guard";
import { PredictionQueryDto } from "./dto/prediction-query.dto";
import { PredictionsService } from "./predictions.service";

// Análisis predictivo y por sector: solo supervisión y administración. Apoya decisiones humanas; no ordena nada.
@Controller("admin/predictions")
@UseGuards(WorkerSessionGuard, RolesGuard)
@Roles(UserRole.SUPERVISOR, UserRole.ADMIN)
export class PredictionsController {
  constructor(private readonly predictions: PredictionsService) {}

  @Get("overview")
  overview(@Query() query: PredictionQueryDto) {
    return this.predictions.overview(query.modelId);
  }

  @Get("sectors")
  sectors() {
    return this.predictions.sectors();
  }

  // Solo la administración activa una versión de modelo.
  @Post("models/:id/approve")
  @Roles(UserRole.ADMIN)
  @UseGuards(CitizenOriginGuard)
  approve(@Param("id", new ParseUUIDPipe()) id: string, @Req() request: AuthenticatedRequest) {
    if (request.auth.kind !== "worker") throw new UnauthorizedException("Se requiere una sesión municipal válida.");
    return this.predictions.approve(request.auth.id, id);
  }
}
