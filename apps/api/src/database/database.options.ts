import type { TypeOrmModuleOptions } from "@nestjs/typeorm";
import type { DataSourceOptions } from "typeorm";
import { entities } from "./entities";
import { InitialSchema1760000000000 } from "./migrations/1760000000000-initial-schema";

export interface DatabaseEnvironment {
  enabled: boolean;
  poolSize: number;
  ssl: boolean;
  url: string;
}

export function readDatabaseEnvironment(env: NodeJS.ProcessEnv = process.env): DatabaseEnvironment {
  return {
    enabled: env.DATABASE_ENABLED === "true",
    poolSize: Number(env.DATABASE_POOL_SIZE ?? 10),
    ssl: env.DATABASE_SSL === "true",
    url: env.DATABASE_URL ?? "postgresql://postgres:change_me@localhost:5432/bagua_limpia",
  };
}

export function createDataSourceOptions(environment: DatabaseEnvironment): DataSourceOptions {
  return {
    type: "postgres",
    url: environment.url,
    entities,
    migrations: [InitialSchema1760000000000],
    migrationsRun: false,
    synchronize: false,
    logging: false,
    ssl: environment.ssl ? { rejectUnauthorized: true } : false,
    extra: { max: environment.poolSize },
  };
}

export function createNestDatabaseOptions(environment: DatabaseEnvironment): TypeOrmModuleOptions {
  return {
    ...createDataSourceOptions(environment),
    autoLoadEntities: true,
    manualInitialization: !environment.enabled,
    retryAttempts: 3,
    retryDelay: 1500,
    verboseRetryLog: true,
  };
}
