import { GUARDS_METADATA } from "@nestjs/common/constants";
import { UserRole } from "../generated/prisma/client";
import { ROLES_KEY } from "../auth/decorators/roles.decorator";
import { RolesGuard } from "../auth/guards/roles.guard";
import { WorkerSessionGuard } from "../auth/guards/worker-session.guard";
import { AdminCategoriesController } from "./admin-categories.controller";
import type { IncidentsService } from "./incidents.service";

describe("AdminCategoriesController", () => {
  it("exige sesión municipal y rol ADMIN", () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, AdminCategoriesController)).toEqual([
      WorkerSessionGuard,
      RolesGuard,
    ]);
    expect(Reflect.getMetadata(ROLES_KEY, AdminCategoriesController)).toEqual([UserRole.ADMIN]);
  });

  it("delega el listado y las mutaciones sin aceptar un código editable", async () => {
    const calls: string[] = [];
    const incidents = {
      listAdminCategories: async () => {
        calls.push("list");
        return { categories: [] };
      },
      createCategory: async () => {
        calls.push("create");
        return { category: { id: "id", code: "id" } };
      },
      updateCategory: async () => {
        calls.push("update");
        return { category: { id: "id", code: "id" } };
      },
      deleteCategory: async () => {
        calls.push("delete");
        return { deleted: true };
      },
    } as unknown as IncidentsService;
    const controller = new AdminCategoriesController(incidents);

    await controller.list();
    await controller.create({ name: "Nueva categoría" });
    await controller.update("65a43625-4bce-4cec-8748-a164aa716fbd", { name: "Etiqueta editada" });
    await controller.remove("65a43625-4bce-4cec-8748-a164aa716fbd");

    expect(calls).toEqual(["list", "create", "update", "delete"]);
  });
});
