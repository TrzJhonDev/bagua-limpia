import { Body, Controller, Post, Req, Res, UseGuards } from "@nestjs/common";
import type { Request, Response } from "express";
import { SessionService } from "../auth/session.service";
import { CitizenOriginGuard } from "../incidents/guards/citizen-origin.guard";
import { CitizenRegistrationService } from "./citizen-registration.service";
import { RegisterCitizenDto } from "./dto/register-citizen.dto";

@Controller("auth/citizen")
export class CitizenRegistrationController {
  constructor(
    private readonly registration: CitizenRegistrationService,
    private readonly sessions: SessionService,
  ) {}

  @Post("register")
  @UseGuards(CitizenOriginGuard)
  async register(@Body() input: RegisterCitizenDto, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await this.sessions.revoke(request.cookies?.[this.sessions.cookieName]);
    const result = await this.registration.register(input, request.ip || request.socket.remoteAddress || "unknown");
    response.cookie(this.sessions.cookieName, result.token, this.sessions.cookieOptions(result.expiresAt));
    return { principal: result.principal, expiresAt: result.expiresAt };
  }
}
