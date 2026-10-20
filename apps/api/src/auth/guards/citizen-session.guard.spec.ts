import { UnauthorizedException } from "@nestjs/common";
import type { ExecutionContext } from "@nestjs/common";
import type { SessionService } from "../session.service";
import { CitizenSessionGuard } from "./citizen-session.guard";

function context(cookie = "session-token") {
  const request = { cookies: { bagua_session: cookie } };
  return {
    request,
    execution: {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext,
  };
}

describe("CitizenSessionGuard", () => {
  it("rechaza una solicitud sin sesión ciudadana", async () => {
    const sessions = {
      cookieName: "bagua_session",
      resolve: async () => null,
    } as unknown as SessionService;

    await expect(new CitizenSessionGuard(sessions).canActivate(context().execution)).rejects.toThrow(UnauthorizedException);
  });

  it("acepta una sesión ciudadana y adjunta el principal a la solicitud", async () => {
    const sessions = {
      cookieName: "bagua_session",
      resolve: async () => ({ kind: "citizen" as const, id: "citizen-id", identityVerified: false }),
    } as unknown as SessionService;
    const current = context();

    await expect(new CitizenSessionGuard(sessions).canActivate(current.execution)).resolves.toBe(true);
    expect((current.request as { auth?: { kind: string } }).auth?.kind).toBe("citizen");
  });

  it("rechaza una sesión del personal", async () => {
    const sessions = {
      cookieName: "bagua_session",
      resolve: async () => ({ kind: "worker" as const, id: "worker-id", fullName: "Personal", role: "ADMIN" }),
    } as unknown as SessionService;

    await expect(new CitizenSessionGuard(sessions).canActivate(context().execution)).rejects.toThrow(UnauthorizedException);
  });
});
