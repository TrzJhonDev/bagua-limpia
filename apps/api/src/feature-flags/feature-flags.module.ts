import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { CitizenOriginGuard } from "../incidents/guards/citizen-origin.guard";
import { FeatureFlagsController } from "./feature-flags.controller";
import { FeatureFlagsService } from "./feature-flags.service";

@Module({
  imports: [AuthModule],
  controllers: [FeatureFlagsController],
  providers: [FeatureFlagsService, CitizenOriginGuard],
  exports: [FeatureFlagsService],
})
export class FeatureFlagsModule {}
