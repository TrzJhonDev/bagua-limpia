import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Request } from "express";

@Injectable()
export class CitizenOriginGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    const expectedOrigin = new URL(this.config.get<string>("WEB_ORIGIN", "http://localhost:3000")).origin;
    const origin = request.get("origin");

    if (origin !== expectedOrigin) {
      throw new ForbiddenException("El origen de la solicitud no está autorizado.");
    }
    return true;
  }
}
