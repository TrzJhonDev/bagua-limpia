import { UnauthorizedException } from "@nestjs/common";
import { GUARDS_METADATA } from "@nestjs/common/constants";
import { CitizenSessionGuard } from "../auth/guards/citizen-session.guard";
import type { AuthenticatedRequest } from "../auth/types/auth.types";
import { IncidentsController } from "./incidents.controller";
import type { IncidentsService } from "./incidents.service";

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
      auth: { kind: "citizen", id: "citizen-from-session", identityVerified: false },
    } as AuthenticatedRequest;

    await expect(new IncidentsController(incidents).listOwn(request)).resolves.toEqual({ reports: [] });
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
      auth: { kind: "citizen", id: "citizen-from-session", identityVerified: false },
    } as AuthenticatedRequest;

    await expect(new IncidentsController(incidents).getOwn("BL-2026-000001", request)).resolves.toEqual({
      report: { code: "BL-2026-000001" },
    });
    expect(calls).toEqual([["citizen-from-session", "BL-2026-000001"]]);
  });

  it("no delega la consulta si el principal no es ciudadano", () => {
    const incidents = {
      listCitizenIncidents: () => {
        throw new Error("No debe consultar la base de datos.");
      },
    } as unknown as IncidentsService;
    const request = {
      auth: { kind: "worker", id: "worker-id", fullName: "Personal", role: "ADMIN" },
    } as AuthenticatedRequest;

    expect(() => new IncidentsController(incidents).listOwn(request)).toThrow(UnauthorizedException);
    expect(() => new IncidentsController(incidents).getOwn("BL-2026-000001", request)).toThrow(UnauthorizedException);
  });
});
