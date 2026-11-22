import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { validateEnvironment } from "./config/environment";
import { AuthModule } from "./auth/auth.module";
import { FeatureFlagsModule } from "./feature-flags/feature-flags.module";
import { HealthModule } from "./health/health.module";
import { IncidentsModule } from "./incidents/incidents.module";
import { PrismaModule } from "./prisma/prisma.module";
import { WorkersModule } from "./workers/workers.module";
import { IdentityModule } from "./identity/identity.module";
import { LegalModule } from "./legal/legal.module";
import { CitizenRecoveryModule } from "./citizen-recovery/citizen-recovery.module";
import { ReportsModule } from "./reports/reports.module";
import { PredictionsModule } from "./predictions/predictions.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ["../../.env", ".env"],
      validate: validateEnvironment,
    }),
    PrismaModule,
    AuthModule,
    HealthModule,
    FeatureFlagsModule,
    IncidentsModule,
    WorkersModule,
    IdentityModule,
    LegalModule,
    CitizenRecoveryModule,
    ReportsModule,
    PredictionsModule,
  ],
})
export class AppModule {}
