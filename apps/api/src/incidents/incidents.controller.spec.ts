import { UnauthorizedException } from "@nestjs/common";
import { GUARDS_METADATA } from "@nestjs/common/constants";
import { CitizenSessionGuard } from "../auth/guards/citizen-session.guard";
import type { AuthenticatedRequest } from "../auth/types/auth.types";
import { IncidentsController } from "./incidents.controller";
import type { IncidentsService } from "./incidents.service";
import type { LocationService } from "./location.service";

type LocationControllerStub = {
  getClientConfig: () => unknown;
  search: (query: string | undefined) => Promise<unknown>;
  reverse: (latitude: string | undefined, longitude: string | undefined) => Promise<unknown>;
};

function createController(incidents: IncidentsService, locations?: LocationControllerStub) {
  return new IncidentsController(
    incidents,
    (locations ?? {
      getClientConfig: () => ({}),
      search: async () => ({ results: [] }),
      reverse: async () => ({ result: null }),
    }) as unknown as LocationService,
  );
}

describe("IncidentsController", () => {
  it("protege todas las rutas con una sesión ciudadana", () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, IncidentsController)).toEqual([CitizenSessionGuard]);
  });

  it("obtiene el identificador exclusivamente de la sesión validada", async () => {
    const calls: string[] = [];
    const incidents = {
      listCitizenIncidents: async (citizenId: string) => {
        calls.push(citizenId);
        return { reports: [] };
      },
    } as unknown as IncidentsService;
    const request = {
      auth: {
        kind: "citizen",
        id: "citizen-from-session",
        identityVerified: false,
      },
    } as AuthenticatedRequest;

    await expect(createController(incidents).listOwn(request)).resolves.toEqual({ reports: [] });
    expect(calls).toEqual(["citizen-from-session"]);
  });

  it("consulta el detalle usando el código de ruta y el ciudadano de la sesión", async () => {
    const calls: string[][] = [];
    const incidents = {
      getCitizenIncident: async (citizenId: string, code: string) => {
        calls.push([citizenId, code]);
        return { report: { code } };
      },
    } as unknown as IncidentsService;
    const request = {
      auth: {
        kind: "citizen",
        id: "citizen-from-session",
        identityVerified: false,
      },
    } as AuthenticatedRequest;

    await expect(createController(incidents).getOwn("BL-2026-000001", request)).resolves.toEqual({
      report: { code: "BL-2026-000001" },
    });
    expect(calls).toEqual([["citizen-from-session", "BL-2026-000001"]]);
  });

  it("crea únicamente con el ciudadano obtenido de la sesión validada", async () => {
    const calls: unknown[][] = [];
    const incidents = {
      create: async (...args: unknown[]) => {
        calls.push(args);
        return {
          incident: { code: "BL-L-2026-ABCDEF123456", localSandbox: true },
        };
      },
    } as unknown as IncidentsService;
    const request = {
      auth: {
        kind: "citizen",
        id: "citizen-from-session",
        identityVerified: false,
      },
    } as AuthenticatedRequest;
    const input = {
      categoryId: "c7afc370-3ea4-4909-b2f6-d0d52ab2f61a",
      description: "Residuos acumulados junto al contenedor municipal.",
      location: { latitude: -5.637, longitude: -78.531 },
    };

    await expect(createController(incidents).create(input, "ab6c0e30-3a95-4bbb-9421-ea05d1de0cd5", request)).resolves.toMatchObject({
      incident: { localSandbox: true },
    });
    expect(calls).toEqual([["citizen-from-session", "ab6c0e30-3a95-4bbb-9421-ea05d1de0cd5", input]]);
  });

  it("consulta la disponibilidad local usando únicamente el ciudadano de la sesión", async () => {
    const calls: string[] = [];
    const incidents = {
      getLocalSandboxAvailability: async (citizenId: string) => {
        calls.push(citizenId);
        return { localSandboxAvailable: true };
      },
    } as unknown as IncidentsService;
    const request = {
      auth: {
        kind: "citizen",
        id: "citizen-from-session",
        identityVerified: false,
      },
    } as AuthenticatedRequest;

    await expect(createController(incidents).getLocalSandboxAvailability(request)).resolves.toEqual({
      localSandboxAvailable: true,
    });
    expect(calls).toEqual(["citizen-from-session"]);
  });

  it("no delega la consulta si el principal no es ciudadano", () => {
    const incidents = {
      listCitizenIncidents: () => {
        throw new Error("No debe consultar la base de datos.");
      },
    } as unknown as IncidentsService;
    const request = {
      auth: {
        kind: "worker",
        id: "worker-id",
        fullName: "Personal",
        role: "ADMIN",
      },
    } as AuthenticatedRequest;

    expect(() => createController(incidents).listOwn(request)).toThrow(UnauthorizedException);
    expect(() => createController(incidents).getOwn("BL-2026-000001", request)).toThrow(UnauthorizedException);
    expect(() => createController(incidents).getLocalSandboxAvailability(request)).toThrow(UnauthorizedException);
  });

  it("expone configuración y búsqueda solo a una sesión ciudadana", async () => {
    const incidents = {} as IncidentsService;
    const calls: Array<string | undefined> = [];
    const locations = {
      getClientConfig: () => ({ serviceArea: { approximate: true } }),
      search: async (query: string | undefined) => {
        calls.push(query);
        return { results: [] };
      },
      reverse: async (latitude: string | undefined, longitude: string | undefined) => {
        calls.push(`${latitude},${longitude}`);
        return { result: { displayName: "Jirón Comercio, Bagua" } };
      },
    };
    const citizen = {
      auth: { kind: "citizen", id: "citizen-from-session", identityVerified: false },
    } as AuthenticatedRequest;
    const worker = {
      auth: { kind: "worker", id: "worker-id", fullName: "Personal", role: "ADMIN" },
    } as AuthenticatedRequest;
    const controller = createController(incidents, locations);

    expect(controller.getLocationConfig(citizen)).toEqual({ serviceArea: { approximate: true } });
    await expect(controller.searchLocations("Jirón Comercio", citizen)).resolves.toEqual({ results: [] });
    await expect(controller.reverseLocation("-5.639", "-78.532", citizen)).resolves.toEqual({
      result: { displayName: "Jirón Comercio, Bagua" },
    });
    expect(calls).toEqual(["Jirón Comercio", "-5.639,-78.532"]);
    expect(() => controller.getLocationConfig(worker)).toThrow(UnauthorizedException);
    expect(() => controller.searchLocations("Jirón Comercio", worker)).toThrow(UnauthorizedException);
    expect(() => controller.reverseLocation("-5.639", "-78.532", worker)).toThrow(UnauthorizedException);
  });
});
