import { Module } from "@nestjs/common";
import { AdminAccessController } from "./admin-access.controller";
import { AuthController } from "./auth.controller";
import { AuthCryptoService } from "./auth-crypto.service";
import { AuthRateLimitService } from "./auth-rate-limit.service";
import { AuthService } from "./auth.service";
import { RolesGuard } from "./guards/roles.guard";
import { CitizenSessionGuard } from "./guards/citizen-session.guard";
import { WorkerSessionGuard } from "./guards/worker-session.guard";
import { SessionService } from "./session.service";

@Module({
  controllers: [AuthController, AdminAccessController],
  providers: [
    AuthService,
    AuthCryptoService,
    AuthRateLimitService,
    SessionService,
    WorkerSessionGuard,
    CitizenSessionGuard,
    RolesGuard,
  ],
  exports: [AuthCryptoService, AuthRateLimitService, SessionService, WorkerSessionGuard, CitizenSessionGuard, RolesGuard],
})
export class AuthModule {}
