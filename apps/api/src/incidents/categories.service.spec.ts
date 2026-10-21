import { ConflictException } from "@nestjs/common";
import type { PrismaService } from "../prisma/prisma.service";
import { IncidentsService } from "./incidents.service";

const categoryId = "65a43625-4bce-4cec-8748-a164aa716fbd";

type AsyncMock<T> = ((...args: unknown[]) => Promise<T>) & { calls: unknown[][] };

function resolvedMock<T>(value: T): AsyncMock<T> {
  const calls: unknown[][] = [];
  const mock = (async (...args: unknown[]) => {
    calls.push(args);
    return value;
  }) as AsyncMock<T>;
  mock.calls = calls;
  return mock;
}

function rejectedMock(error: unknown): AsyncMock<never> {
  const calls: unknown[][] = [];
  const mock = (async (...args: unknown[]) => {
    calls.push(args);
    throw error;
  }) as AsyncMock<never>;
  mock.calls = calls;
  return mock;
}

describe("IncidentsService category management", () => {
  it("lista categorías activas e inactivas con código estable y uso", async () => {
    const findMany = resolvedMock([
      {
        id: categoryId,
        name: "Contenedor lleno",
        description: "Contenedor sin capacidad disponible.",
        active: true,
        _count: { incidents: 2 },
      },
    ]);
    const service = new IncidentsService({
      enabled: true,
      db: { category: { findMany } },
    } as unknown as PrismaService);

    await expect(service.listAdminCategories()).resolves.toEqual({
      categories: [
        {
          id: categoryId,
          code: categoryId,
          name: "Contenedor lleno",
          description: "Contenedor sin capacidad disponible.",
          active: true,
          incidentCount: 2,
        },
      ],
    });
  });

  it("crea una categoría con UUID inmutable generado por Prisma", async () => {
    const create = resolvedMock({
      id: categoryId,
      name: "Poda y residuos vegetales",
      description: null,
      active: true,
    });
    const service = new IncidentsService({
      enabled: true,
      db: { category: { create } },
    } as unknown as PrismaService);

    await expect(service.createCategory({ name: "Poda y residuos vegetales" })).resolves.toEqual({
      category: {
        id: categoryId,
        code: categoryId,
        name: "Poda y residuos vegetales",
        description: null,
        active: true,
        incidentCount: 0,
      },
    });
    expect(create.calls[0]?.[0]).toEqual({
      data: { name: "Poda y residuos vegetales", description: null },
      select: { id: true, name: true, description: true, active: true },
    });
  });

  it("traduce la etiqueta duplicada a un conflicto comprensible", async () => {
    const service = new IncidentsService({
      enabled: true,
      db: { category: { create: rejectedMock({ code: "P2002" }) } },
    } as unknown as PrismaService);

    await expect(service.createCategory({ name: "Contenedor lleno" })).rejects.toThrow(
      ConflictException,
    );
  });

  it("edita la etiqueta y activación sin cambiar el código estable", async () => {
    const update = resolvedMock({
      id: categoryId,
      name: "Contenedor desbordado",
      description: null,
      active: false,
      _count: { incidents: 0 },
    });
    const service = new IncidentsService({
      enabled: true,
      db: { category: { update } },
    } as unknown as PrismaService);

    const result = await service.updateCategory(categoryId, {
      name: "Contenedor desbordado",
      active: false,
    });

    expect(result.category.code).toBe(categoryId);
    expect(result.category).toMatchObject({ name: "Contenedor desbordado", active: false });
    expect(update.calls[0]?.[0]).toMatchObject({ where: { id: categoryId } });
  });

  it("rechaza eliminar una categoría utilizada y no ejecuta delete", async () => {
    const deleteCategory = resolvedMock({ id: categoryId });
    const service = new IncidentsService({
      enabled: true,
      db: {
        category: {
          findUnique: resolvedMock({ id: categoryId, _count: { incidents: 3 } }),
          delete: deleteCategory,
        },
      },
    } as unknown as PrismaService);

    await expect(service.deleteCategory(categoryId)).rejects.toThrow(ConflictException);
    expect(deleteCategory.calls).toHaveLength(0);
  });
});
