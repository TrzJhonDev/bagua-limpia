import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { FeatureFlagsModule } from "./feature-flags/feature-flags.module";
import { HealthModule } from "./health/health.module";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ["../../.env", ".env"] }),
    HealthModule,
    FeatureFlagsModule,
  ],
})
export class AppModule {}
