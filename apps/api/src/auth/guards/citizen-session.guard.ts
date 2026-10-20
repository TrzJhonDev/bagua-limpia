import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import type { Request } from "express";
import { SessionService } from "../session.service";
import type { AuthenticatedRequest } from "../types/auth.types";

@Injectable()
export class CitizenSessionGuard implements CanActivate {
  constructor(private readonly sessions: SessionService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    const principal = await this.sessions.resolve(request.cookies?.[this.sessions.cookieName]);
    if (!principal || principal.kind !== "citizen") {
      throw new UnauthorizedException("Se requiere una sesión ciudadana válida.");
    }
    (request as AuthenticatedRequest).auth = principal;
    return true;
  }
}
