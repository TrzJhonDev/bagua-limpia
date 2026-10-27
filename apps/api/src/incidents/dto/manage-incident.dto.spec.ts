import "reflect-metadata";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { IncidentStatus } from "../../generated/prisma/client";
import { ListAdminIncidentsQueryDto, UpdateIncidentStatusDto } from "./manage-incident.dto";

describe("Incident management DTOs", () => {
  it("normaliza filtros administrativos válidos", async () => {
    const query = plainToInstance(ListAdminIncidentsQueryDto, {
      status: IncidentStatus.REPORTED,
      categoryId: "c7afc370-3ea4-4909-b2f6-d0d52ab2f61a",
      search: "  BL-L-2026  ",
    });
    await expect(validate(query)).resolves.toHaveLength(0);
    expect(query.search).toBe("BL-L-2026");
  });

  it("rechaza estados, categorías y búsquedas inválidas", async () => {
    const query = plainToInstance(ListAdminIncidentsQueryDto, {
      status: "PENDING",
      categoryId: "not-a-uuid",
      search: "x".repeat(31),
    });
    expect(await validate(query)).toHaveLength(3);
  });

  it("requiere una observación pública al cambiar de estado", async () => {
    const valid = plainToInstance(UpdateIncidentStatusDto, {
      status: IncidentStatus.VERIFIED,
      publicObservation: "  El reporte fue revisado por el equipo municipal.  ",
      internalObservation: "  Validación operativa completada.  ",
    });
    await expect(validate(valid)).resolves.toHaveLength(0);
    expect(valid.publicObservation).toBe("El reporte fue revisado por el equipo municipal.");

    const invalid = plainToInstance(UpdateIncidentStatusDto, {
      status: IncidentStatus.RESOLVED,
      publicObservation: " ",
    });
    expect(await validate(invalid)).not.toHaveLength(0);
  });
});
