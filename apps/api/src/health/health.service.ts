import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../prisma/prisma.service";

@Injectable()
export class HealthService {
  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async check() {
    const checkedAt = new Date().toISOString();
    const databaseEnabled = this.config.get<string>("DATABASE_ENABLED") === "true";

    if (!databaseEnabled) {
      return {
        status: "ok",
        service: "bagua-limpia-api",
        database: {
          status: "disabled",
          message: "La persistencia está preparada pero desactivada en este entorno.",
        },
        timestamp: checkedAt,
      };
    }

    try {
      await this.prisma.ping();
      return {
        status: "ok",
        service: "bagua-limpia-api",
        database: { status: "available" },
        timestamp: checkedAt,
      };
    } catch {
      throw new ServiceUnavailableException({
        status: "unavailable",
        service: "bagua-limpia-api",
        database: {
          status: "unavailable",
          message: "No fue posible comprobar la conexión con Neon PostgreSQL.",
        },
        timestamp: checkedAt,
      });
    }
  }
}
