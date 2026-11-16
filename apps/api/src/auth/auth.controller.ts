import { Body, Controller, Get, Post, Req, Res, UnauthorizedException } from "@nestjs/common";
import type { Request, Response } from "express";
import { AuthService } from "./auth.service";
import { CitizenLoginDto } from "./dto/citizen-login.dto";
import { WorkerLoginDto } from "./dto/worker-login.dto";
import { SessionService } from "./session.service";

@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
  ) {}

  @Post("citizen/session")
  async citizenLogin(
    @Body() input: CitizenLoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.sessions.revoke(request.cookies?.[this.sessions.cookieName]);
    const result = await this.auth.citizenLogin(input.dni, input.pin, this.remoteAddress(request));
    response.cookie(this.sessions.cookieName, result.token, this.sessions.cookieOptions(result.expiresAt));
    return { principal: result.principal, expiresAt: result.expiresAt };
  }

  @Post("worker/session")
  async workerLogin(
    @Body() input: WorkerLoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.sessions.revoke(request.cookies?.[this.sessions.cookieName]);
    const result = await this.auth.workerLogin(input.dni, input.password, this.remoteAddress(request));
    response.cookie(this.sessions.cookieName, result.token, this.sessions.cookieOptions(result.expiresAt));
    return { principal: result.principal, expiresAt: result.expiresAt };
  }

  @Get("session")
  async currentSession(@Req() request: Request) {
    const principal = await this.sessions.resolve(request.cookies?.[this.sessions.cookieName]);
    if (!principal) throw new UnauthorizedException("No existe una sesión válida.");
    return { principal };
  }

  @Post("logout")
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await this.sessions.revoke(request.cookies?.[this.sessions.cookieName]);
    response.clearCookie(this.sessions.cookieName, this.sessions.cookieOptions());
    return { success: true };
  }

  private remoteAddress(request: Request) {
    return request.ip || request.socket.remoteAddress || "unknown";
  }
}
