import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { IdentityModule } from "../identity/identity.module";
import { CitizenOriginGuard } from "../incidents/guards/citizen-origin.guard";
import { LegalModule } from "../legal/legal.module";
import { AdminWorkersController } from "./admin-workers.controller";
import { WorkerActivationController } from "./worker-activation.controller";
import { WorkerActivationService } from "./worker-activation.service";
import { WorkersService } from "./workers.service";

@Module({
  imports: [AuthModule, IdentityModule, LegalModule],
  controllers: [AdminWorkersController, WorkerActivationController],
  providers: [WorkersService, WorkerActivationService, CitizenOriginGuard],
})
export class WorkersModule {}
