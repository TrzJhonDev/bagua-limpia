import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaClient } from "../generated/prisma/client";
import { createDatabaseAdapter } from "./database-adapter";

@Injectable()
export class PrismaService implements OnModuleInit, OnModuleDestroy {
  private client: PrismaClient | undefined;

  constructor(private readonly config: ConfigService) {}

  async onModuleInit() {
    if (!this.enabled) return;

    const connectionString = this.config.getOrThrow<string>("DATABASE_URL");
    const adapter = createDatabaseAdapter(connectionString);
    this.client = new PrismaClient({ adapter });
    await this.client.$connect();
  }

  async onModuleDestroy() {
    await this.client?.$disconnect();
  }

  get enabled() {
    return this.config.get<string>("DATABASE_ENABLED") === "true";
  }

  get db() {
    if (!this.client) {
      throw new Error("Prisma no está activo en este entorno.");
    }
    return this.client;
  }

  async ping() {
    await this.db.$queryRaw`SELECT 1`;
  }
}
