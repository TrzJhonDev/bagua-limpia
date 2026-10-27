import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { AdminCategoriesController } from "./admin-categories.controller";
import { AdminIncidentsController } from "./admin-incidents.controller";
import { IncidentsController } from "./incidents.controller";
import { CitizenOriginGuard } from "./guards/citizen-origin.guard";
import { IncidentsService } from "./incidents.service";
import { IncidentPhotoStorage } from "./incident-photo.storage";
import { LocationService } from "./location.service";

@Module({
  imports: [AuthModule],
  controllers: [IncidentsController, AdminIncidentsController, AdminCategoriesController],
  providers: [IncidentsService, IncidentPhotoStorage, LocationService, CitizenOriginGuard],
})
export class IncidentsModule {}
