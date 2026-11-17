import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { CitizenOriginGuard } from "../incidents/guards/citizen-origin.guard";
import { AdminCitizenPinResetController } from "./admin-citizen-pin-reset.controller";
import { CitizenPinResetController } from "./citizen-pin-reset.controller";
import { CitizenPinResetService } from "./citizen-pin-reset.service";

@Module({
  imports: [AuthModule],
  controllers: [AdminCitizenPinResetController, CitizenPinResetController],
  providers: [CitizenPinResetService, CitizenOriginGuard],
})
export class CitizenRecoveryModule {}
