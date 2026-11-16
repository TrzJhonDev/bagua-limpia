import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AuthModule } from "../auth/auth.module";
import { CitizenOriginGuard } from "../incidents/guards/citizen-origin.guard";
import { LegalModule } from "../legal/legal.module";
import { CitizenRegistrationController } from "./citizen-registration.controller";
import { CitizenRegistrationService } from "./citizen-registration.service";
import {
  ApisPeruIdentityProvider,
  DisabledIdentityProvider,
  IDENTITY_PROVIDER,
  ReniecPideIdentityProvider,
  SimulatedIdentityProvider,
  type IdentityProviderName,
} from "./identity-provider";
import { IdentityController } from "./identity.controller";
import { IdentityVerificationService } from "./identity-verification.service";

@Module({
  imports: [AuthModule, LegalModule],
  controllers: [IdentityController, CitizenRegistrationController],
  providers: [
    IdentityVerificationService,
    CitizenRegistrationService,
    CitizenOriginGuard,
    {
      provide: IDENTITY_PROVIDER,
      inject: [ConfigService],
      // La validación del entorno ya impide usar el simulador y apisperu en producción.
      useFactory: (config: ConfigService) => {
        const name = config.get<IdentityProviderName>("IDENTITY_VERIFICATION_PROVIDER", "disabled");
        if (name === "simulated") return new SimulatedIdentityProvider();
        if (name === "apisperu") {
          return new ApisPeruIdentityProvider({
            token: config.getOrThrow<string>("APISPERU_TOKEN"),
            baseUrl: config.get<string>("APISPERU_BASE_URL", "https://dniruc.apisperu.com"),
            monthlyQuota: Number(config.get<string>("APISPERU_MONTHLY_QUOTA", "1000")),
          });
        }
        if (name === "reniec-pide") return new ReniecPideIdentityProvider();
        return new DisabledIdentityProvider();
      },
    },
  ],
  exports: [IdentityVerificationService],
})
export class IdentityModule {}
