import { Body, Controller, Post, Req, Res, UseGuards } from "@nestjs/common";
import type { Request, Response } from "express";
import { SessionService } from "../auth/session.service";
import { CitizenOriginGuard } from "../incidents/guards/citizen-origin.guard";
import { ActivateWorkerDto } from "./dto/activate-worker.dto";
import { WorkerActivationService } from "./worker-activation.service";

@Controller("auth/worker")
export class WorkerActivationController {
  constructor(
    private readonly activation: WorkerActivationService,
    private readonly sessions: SessionService,
  ) {}

  // Público: la persona aún no tiene contraseña. Lo protege el código de un solo uso y el límite de intentos.
  @Post("activate")
  @UseGuards(CitizenOriginGuard)
  async activate(@Body() input: ActivateWorkerDto, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await this.sessions.revoke(request.cookies?.[this.sessions.cookieName]);
    const result = await this.activation.activate(input, request.ip || request.socket.remoteAddress || "unknown");
    response.cookie(this.sessions.cookieName, result.token, this.sessions.cookieOptions(result.expiresAt));
    return { principal: result.principal, expiresAt: result.expiresAt };
  }
}
