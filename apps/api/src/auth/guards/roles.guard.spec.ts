import { ForbiddenException } from "@nestjs/common";
import type { ExecutionContext } from "@nestjs/common";
import type { Reflector } from "@nestjs/core";
import { UserRole } from "../../generated/prisma/client";
import { RolesGuard } from "./roles.guard";

function context(role: UserRole) {
  return {
    getHandler: () => function handler() {},
    getClass: () => class Controller {},
    switchToHttp: () => ({
      getRequest: () => ({ auth: { kind: "worker", id: "worker-id", fullName: "Personal", role } }),
    }),
  } as unknown as ExecutionContext;
}

describe("RolesGuard", () => {
  it("permite al administrador una operación administrativa", () => {
    const reflector = { getAllAndOverride: () => [UserRole.ADMIN] } as unknown as Reflector;
    expect(new RolesGuard(reflector).canActivate(context(UserRole.ADMIN))).toBe(true);
  });

  it("rechaza al operador en una operación exclusiva del administrador", () => {
    const reflector = { getAllAndOverride: () => [UserRole.ADMIN] } as unknown as Reflector;
    expect(() => new RolesGuard(reflector).canActivate(context(UserRole.OPERATOR))).toThrow(ForbiddenException);
  });
});
