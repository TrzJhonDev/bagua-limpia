import { Body, Controller, Post, Req, Res, UseGuards } from "@nestjs/common";
import type { Request, Response } from "express";
import { SessionService } from "../auth/session.service";
import { CitizenOriginGuard } from "../incidents/guards/citizen-origin.guard";
import { CitizenPinResetService } from "./citizen-pin-reset.service";
import { RedeemPinResetDto } from "./dto/pin-reset.dto";

@Controller("auth/citizen")
export class CitizenPinResetController {
  constructor(
    private readonly resets: CitizenPinResetService,
    private readonly sessions: SessionService,
  ) {}

  // Público: la persona olvidó su PIN. Lo protege el código de un solo uso y el límite de intentos.
  @Post("pin-reset")
  @UseGuards(CitizenOriginGuard)
  async redeem(@Body() input: RedeemPinResetDto, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await this.sessions.revoke(request.cookies?.[this.sessions.cookieName]);
    const result = await this.resets.redeem(input, request.ip || request.socket.remoteAddress || "unknown");
    response.cookie(this.sessions.cookieName, result.token, this.sessions.cookieOptions(result.expiresAt));
    return { principal: result.principal, expiresAt: result.expiresAt };
  }
}
