import { Body, Controller, Get, Patch, Req, UnauthorizedException, UseGuards } from "@nestjs/common";
import { UserRole } from "../generated/prisma/client";
import { Roles } from "../auth/decorators/roles.decorator";
import { RolesGuard } from "../auth/guards/roles.guard";
import { WorkerSessionGuard } from "../auth/guards/worker-session.guard";
import type { AuthenticatedRequest } from "../auth/types/auth.types";
import { CitizenOriginGuard } from "../incidents/guards/citizen-origin.guard";
import { UpdatePredictionSettingDto } from "./dto/update-prediction-setting.dto";
import { FeatureFlagsService } from "./feature-flags.service";

@Controller()
export class FeatureFlagsController {
  constructor(private readonly featureFlags: FeatureFlagsService) {}

  // Público: solo el estado, sin quién ni por qué lo cambió.
  @Get("features/prediction")
  async getPredictionStatus() {
    const { feature, technicalSwitch, configuredMode, effectiveMode, available, message } = await this.featureFlags.getPredictionStatus();
    return { feature, technicalSwitch, configuredMode, effectiveMode, available, message };
  }

  @Get("admin/features/prediction")
  @UseGuards(WorkerSessionGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  getPredictionSetting() {
    return this.featureFlags.getPredictionStatus();
  }

  // Solo la administración cambia el estado del módulo; cada cambio exige motivo y queda auditado.
  @Patch("admin/features/prediction")
  @UseGuards(WorkerSessionGuard, RolesGuard, CitizenOriginGuard)
  @Roles(UserRole.ADMIN)
  updatePredictionSetting(@Body() input: UpdatePredictionSettingDto, @Req() request: AuthenticatedRequest) {
    if (request.auth.kind !== "worker") throw new UnauthorizedException("Se requiere una sesión municipal válida.");
    return this.featureFlags.updatePredictionSetting(request.auth.id, input);
  }
}
