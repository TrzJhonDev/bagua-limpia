import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { CitizenOriginGuard } from "../incidents/guards/citizen-origin.guard";
import { LegalController } from "./legal.controller";
import { LegalService } from "./legal.service";

@Module({
  imports: [AuthModule],
  controllers: [LegalController],
  providers: [LegalService, CitizenOriginGuard],
  exports: [LegalService],
})
export class LegalModule {}
