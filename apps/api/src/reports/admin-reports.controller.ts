import { Controller, Get, Query, Req, Res, StreamableFile, UnauthorizedException, UseGuards } from "@nestjs/common";
import type { Response } from "express";
import { UserRole } from "../generated/prisma/client";
import { Roles } from "../auth/decorators/roles.decorator";
import { RolesGuard } from "../auth/guards/roles.guard";
import { WorkerSessionGuard } from "../auth/guards/worker-session.guard";
import type { AuthenticatedRequest } from "../auth/types/auth.types";
import { ReportQueryDto } from "./dto/report-query.dto";
import { ReportsService } from "./reports.service";

// Reportes para la gestión: solo supervisión y administración.
@Controller("admin/reports")
@UseGuards(WorkerSessionGuard, RolesGuard)
@Roles(UserRole.SUPERVISOR, UserRole.ADMIN)
export class AdminReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get("summary")
  summary(@Query() query: ReportQueryDto) {
    return this.reports.summary(query);
  }

  @Get("export.csv")
  async exportCsv(@Query() query: ReportQueryDto, @Req() request: AuthenticatedRequest, @Res({ passthrough: true }) response: Response) {
    if (request.auth.kind !== "worker") throw new UnauthorizedException("Se requiere una sesión municipal válida.");
    const file = await this.reports.exportCsv(request.auth.id, query);
    response.set({
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${file.filename}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    });
    return new StreamableFile(Buffer.from(file.content, "utf8"));
  }
}
