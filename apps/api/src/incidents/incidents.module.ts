import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { AdminIncidentsController } from "./admin-incidents.controller";
import { IncidentsController } from "./incidents.controller";
import { CitizenOriginGuard } from "./guards/citizen-origin.guard";
import { IncidentsService } from "./incidents.service";

@Module({
  imports: [AuthModule],
  controllers: [IncidentsController, AdminIncidentsController],
  providers: [IncidentsService, CitizenOriginGuard],
})
export class IncidentsModule {}
