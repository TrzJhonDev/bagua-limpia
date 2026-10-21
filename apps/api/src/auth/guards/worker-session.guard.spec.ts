import { UnauthorizedException } from "@nestjs/common";
import type { ExecutionContext } from "@nestjs/common";
import { UserRole } from "../../generated/prisma/client";
import type { SessionService } from "../session.service";
import { WorkerSessionGuard } from "./worker-session.guard";

function context(cookie = "session-token") {
  const request = { cookies: { bagua_session: cookie } };
  return {
    request,
    execution: {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext,
  };
}

describe("WorkerSessionGuard", () => {
  it("rechaza una solicitud sin sesión", async () => {
    const sessions = {
      cookieName: "bagua_session",
      resolve: async () => null,
    } as unknown as SessionService;

    await expect(new WorkerSessionGuard(sessions).canActivate(context().execution)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it("rechaza una sesión ciudadana", async () => {
    const sessions = {
      cookieName: "bagua_session",
      resolve: async () => ({ kind: "citizen" as const, id: "citizen-id", identityVerified: false }),
    } as unknown as SessionService;

    await expect(new WorkerSessionGuard(sessions).canActivate(context().execution)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it("acepta una sesión municipal y adjunta el principal", async () => {
    const principal = {
      kind: "worker" as const,
      id: "worker-id",
      fullName: "Personal sintético",
      role: UserRole.ADMIN,
    };
    const sessions = {
      cookieName: "bagua_session",
      resolve: async () => principal,
    } as unknown as SessionService;
    const current = context();

    await expect(new WorkerSessionGuard(sessions).canActivate(current.execution)).resolves.toBe(true);
    expect((current.request as { auth?: typeof principal }).auth).toEqual(principal);
  });
});
