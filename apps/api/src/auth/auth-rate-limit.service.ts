import { HttpException, HttpStatus, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AuthScope } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";

@Injectable()
export class AuthRateLimitService {
  private readonly maxAttempts: number;
  private readonly windowMinutes: number;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    this.maxAttempts = Number(config.get<string>("AUTH_MAX_ATTEMPTS", "5"));
    this.windowMinutes = Number(config.get<string>("AUTH_WINDOW_MINUTES", "15"));
  }

  async check(scope: AuthScope, identifierHash: string, ipHash: string) {
    const since = new Date(Date.now() - this.windowMinutes * 60_000);
    // Solo cuentan los intentos fallidos: entrar bien no debe bloquear a nadie, pero adivinar un PIN sí.
    const onlyFailures = { successful: false };
    const attempts = await this.prisma.db.authAttempt.count({
      where: {
        scope,
        attemptedAt: { gte: since },
        ...onlyFailures,
        OR: [{ identifierHash }, { ipHash }],
      },
    });

    if (attempts >= this.maxAttempts) {
      throw new HttpException(
        { statusCode: 429, message: "Demasiados intentos. Intenta nuevamente más tarde." },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (attempts > 0) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(250 * 2 ** (attempts - 1), 2_000)));
    }
  }

  record(scope: AuthScope, identifierHash: string, ipHash: string, successful: boolean) {
    return this.prisma.db.authAttempt.create({
      data: { scope, identifierHash, ipHash, successful },
    });
  }
}
