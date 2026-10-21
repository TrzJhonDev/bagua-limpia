import { GUARDS_METADATA } from "@nestjs/common/constants";
import { UserRole } from "../generated/prisma/client";
import { ROLES_KEY } from "../auth/decorators/roles.decorator";
import { RolesGuard } from "../auth/guards/roles.guard";
import { WorkerSessionGuard } from "../auth/guards/worker-session.guard";
import { AdminIncidentsController } from "./admin-incidents.controller";
import type { IncidentsService } from "./incidents.service";

describe("AdminIncidentsController", () => {
  it("exige sesión municipal y uno de los roles de trabajador existentes", () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, AdminIncidentsController)).toEqual([
      WorkerSessionGuard,
      RolesGuard,
    ]);
    expect(Reflect.getMetadata(ROLES_KEY, AdminIncidentsController)).toEqual([
      UserRole.OPERATOR,
      UserRole.SUPERVISOR,
      UserRole.ADMIN,
    ]);
  });

  it("delega el resumen en el servicio de incidencias", async () => {
    const expected = { total: 0, byStatus: [], recent: [], categories: [] };
    const incidents = {
      getAdminDashboardSummary: async () => expected,
    } as unknown as IncidentsService;

    await expect(new AdminIncidentsController(incidents).summary()).resolves.toBe(expected);
  });
});
