import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrincipalType } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuthCryptoService } from "./auth-crypto.service";
import type { AuthPrincipal } from "./types/auth.types";

@Injectable()
export class SessionService {
  readonly cookieName: string;
  readonly secureCookie: boolean;
  private readonly ttlMilliseconds: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: AuthCryptoService,
    config: ConfigService,
  ) {
    this.cookieName = config.get<string>("SESSION_COOKIE_NAME", "bagua_session");
    // En producción la cookie siempre es segura. AUTH_COOKIE_SECURE=true la fuerza también en un entorno de pruebas publicado por HTTPS.
    this.secureCookie = config.get<string>("NODE_ENV") === "production" || config.get<string>("AUTH_COOKIE_SECURE") === "true";
    this.ttlMilliseconds = Number(config.get<string>("SESSION_TTL_MINUTES", "480")) * 60_000;
  }

  cookieOptions(expiresAt?: Date) {
    return {
      httpOnly: true,
      secure: this.secureCookie,
      sameSite: "lax" as const,
      path: "/",
      ...(expiresAt ? { expires: expiresAt } : {}),
    };
  }

  async create(principal: AuthPrincipal) {
    const token = this.crypto.createToken();
    const tokenHash = this.crypto.hashToken(token);
    const expiresAt = new Date(Date.now() + this.ttlMilliseconds);

    await this.prisma.db.authSession.create({
      data: {
        tokenHash,
        expiresAt,
        principalType: principal.kind === "worker" ? PrincipalType.WORKER : PrincipalType.CITIZEN,
        workerId: principal.kind === "worker" ? principal.id : null,
        citizenId: principal.kind === "citizen" ? principal.id : null,
      },
    });

    return { token, expiresAt };
  }

  async resolve(token: string | undefined): Promise<AuthPrincipal | null> {
    if (!token || token.length < 32 || token.length > 128) return null;

    const session = await this.prisma.db.authSession.findUnique({
      where: { tokenHash: this.crypto.hashToken(token) },
      include: { worker: { include: { role: true } }, citizen: true },
    });
    if (!session || session.revokedAt || session.expiresAt <= new Date()) return null;

    if (Date.now() - session.lastSeenAt.getTime() > 5 * 60_000) {
      void this.prisma.db.authSession.update({
        where: { id: session.id },
        data: { lastSeenAt: new Date() },
      });
    }

    if (session.principalType === PrincipalType.WORKER && session.worker?.active) {
      return {
        kind: "worker",
        id: session.worker.id,
        fullName: session.worker.fullName,
        role: session.worker.role.code,
      };
    }
    if (session.principalType === PrincipalType.CITIZEN && session.citizen) {
      return { kind: "citizen", id: session.citizen.id, identityVerified: Boolean(session.citizen.identityVerifiedAt) };
    }
    return null;
  }

  async revoke(token: string | undefined) {
    if (!token) return;
    await this.prisma.db.authSession.updateMany({
      where: { tokenHash: this.crypto.hashToken(token), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
