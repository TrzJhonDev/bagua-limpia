import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { TypeOrmModule } from "@nestjs/typeorm";
import { createNestDatabaseOptions } from "./database.options";

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        createNestDatabaseOptions({
          enabled: config.get<string>("DATABASE_ENABLED") === "true",
          poolSize: config.get<number>("DATABASE_POOL_SIZE", 10),
          ssl: config.get<string>("DATABASE_SSL") === "true",
          url: config.getOrThrow<string>("DATABASE_URL"),
        }),
    }),
  ],
  exports: [TypeOrmModule],
})
export class DatabaseModule {}
