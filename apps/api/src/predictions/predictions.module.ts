import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { FeatureFlagsModule } from "../feature-flags/feature-flags.module";
import { CitizenOriginGuard } from "../incidents/guards/citizen-origin.guard";
import { PredictionsController } from "./predictions.controller";
import { PredictionsService } from "./predictions.service";

@Module({
  imports: [AuthModule, FeatureFlagsModule],
  controllers: [PredictionsController],
  providers: [PredictionsService, CitizenOriginGuard],
})
export class PredictionsModule {}
