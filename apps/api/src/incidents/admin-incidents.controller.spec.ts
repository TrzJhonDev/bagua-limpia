import { GUARDS_METADATA } from "@nestjs/common/constants";
import { UserRole } from "../generated/prisma/client";
import { ROLES_KEY } from "../auth/decorators/roles.decorator";
import { RolesGuard } from "../auth/guards/roles.guard";
import { WorkerSessionGuard } from "../auth/guards/worker-session.guard";
import type { AuthenticatedRequest } from "../auth/types/auth.types";
import { CitizenOriginGuard } from "./guards/citizen-origin.guard";
import { AdminIncidentsController } from "./admin-incidents.controller";
import type { IncidentsService } from "./incidents.service";
import type { LocationService } from "./location.service";

const locations = {
  reverse: async () => ({ result: null }),
  getClientConfig: () => ({ map: { tileUrl: "tiles", attribution: "map", maxZoom: 19 } }),
} as unknown as LocationService;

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

    await expect(new AdminIncidentsController(incidents, locations).summary()).resolves.toBe(expected);
  });

  it("protege las lecturas para personal municipal y delega filtros y detalle", async () => {
    const calls: unknown[][] = [];
    const incidents = {
      listAdminIncidents: async (...args: unknown[]) => { calls.push(["list", ...args]); return { incidents: [] }; },
      getAdminIncident: async (...args: unknown[]) => {
        calls.push(["detail", ...args]);
        return { incident: { location: { latitude: 0, longitude: 0, reference: null, mappable: false } } };
      },
    } as unknown as IncidentsService;
    const controller = new AdminIncidentsController(incidents, locations);
    const query = { status: UserRole.ADMIN as never };

    await controller.list(query);
    await controller.detail("BL-L-2026-TEST");

    expect(calls).toEqual([["list", query], ["detail", "BL-L-2026-TEST"]]);
  });

  it("resuelve una referencia ausente solo para coordenadas reales de Bagua", async () => {
    const incidents = {
      getAdminIncident: async () => ({
        incident: {
          code: "BL-L-2026-TEST",
          location: { latitude: -5.639, longitude: -78.532, reference: null, synthetic: true, mappable: true },
        },
      }),
    } as unknown as IncidentsService;
    const locationService = {
      reverse: async () => ({ result: { displayName: "Jirón Comercio, Bagua" } }),
      getClientConfig: () => ({ map: { tileUrl: "tiles", attribution: "map", maxZoom: 19 } }),
    } as unknown as LocationService;

    const result = await new AdminIncidentsController(incidents, locationService).detail("BL-L-2026-TEST");
    expect(result.incident.location.resolvedAddress).toEqual({ displayName: "Jirón Comercio, Bagua" });
  });

  it("restringe el cambio de estado a supervisores y administradores y registra el trabajador", async () => {
    const handler = AdminIncidentsController.prototype.updateStatus;
    expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual([UserRole.SUPERVISOR, UserRole.ADMIN]);
    expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual([CitizenOriginGuard]);

    const calls: unknown[][] = [];
    const incidents = {
      updateAdminIncidentStatus: async (...args: unknown[]) => {
        calls.push(args);
        return { incident: { location: { latitude: 0, longitude: 0, reference: null, mappable: false } } };
      },
    } as unknown as IncidentsService;
    const input = { status: "VERIFIED", publicObservation: "Reporte verificado." } as never;
    const request = {
      auth: { kind: "worker", id: "worker-id", fullName: "Personal", role: UserRole.SUPERVISOR },
    } as AuthenticatedRequest;

    await new AdminIncidentsController(incidents, locations).updateStatus("BL-L-2026-TEST", input, request);
    expect(calls).toEqual([["worker-id", "BL-L-2026-TEST", input]]);
  });
});

describe("AdminIncidentsController map", () => {
  it("delega los filtros y agrega la configuración del mapa", async () => {
    const calls: unknown[] = [];
    const incidents = {
      getAdminIncidentMap: async (query: unknown) => {
        calls.push(query);
        return { points: [], unmapped: { withoutLocation: 0, outsideServiceArea: 0 }, truncated: false, limit: 1000, categories: [] };
      },
    } as unknown as IncidentsService;
    const mapLocations = {
      getClientConfig: () => ({ map: { tileUrl: "tiles", attribution: "map", maxZoom: 19 }, serviceArea: { center: { latitude: 1, longitude: 2 } } }),
    } as unknown as LocationService;
    const query = { statuses: ["REPORTED" as never] };

    const result = await new AdminIncidentsController(incidents, mapLocations).map(query);

    expect(calls).toEqual([query]);
    expect(result.map).toEqual({ tileUrl: "tiles", attribution: "map", maxZoom: 19 });
    expect(result.serviceArea).toEqual({ center: { latitude: 1, longitude: 2 } });
  });
});

describe("AdminIncidentsController heatmap", () => {
  it("delega los filtros y agrega el área de servicio", async () => {
    const calls: unknown[] = [];
    const incidents = {
      getAdminIncidentHeatmap: async (query: unknown) => { calls.push(query); return { cells: [], total: 0 }; },
    } as unknown as IncidentsService;
    const heatLocations = {
      getClientConfig: () => ({ map: {}, serviceArea: { defaultZoom: 15 } }),
    } as unknown as LocationService;
    const query = { statuses: ["REPORTED" as never] };

    const result = await new AdminIncidentsController(incidents, heatLocations).heatmap(query);

    expect(calls).toEqual([query]);
    expect(result.serviceArea).toEqual({ defaultZoom: 15 });
  });
});
