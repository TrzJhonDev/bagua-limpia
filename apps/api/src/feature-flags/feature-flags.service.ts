import { BadRequestException, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { FeatureMode } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { resolvePredictionStatus, type StoredPredictionSetting } from "./prediction-status";

const PREDICTION_FEATURE_KEY = "prediction";

@Injectable()
export class FeatureFlagsService {
  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async getPredictionStatus() {
    return resolvePredictionStatus(
      { systemEnabled: this.config.get<string>("PREDICTION_SYSTEM_ENABLED") === "true", mode: this.config.get<string>("PREDICTION_MODE") },
      await this.readStored(),
    );
  }

  /** Guarda la decisión de la administración: modo, autorización institucional y motivo. Queda en la auditoría. */
  async updatePredictionSetting(actorId: string, input: { mode: FeatureMode; institutionApproved: boolean; reason: string }) {
    if (!this.prisma.enabled) throw new BadRequestException("La base de datos no está activa en este entorno.");
    if (input.mode !== FeatureMode.DISABLED && !input.institutionApproved) {
      throw new BadRequestException("Para habilitar el módulo debes confirmar que existe autorización institucional.");
    }
    const approved = input.mode !== FeatureMode.DISABLED && input.institutionApproved;
    const data = {
      mode: input.mode,
      institutionApproved: approved,
      approvedById: approved ? actorId : null,
      changedById: actorId,
      changeReason: input.reason.trim(),
      changedAt: new Date(),
    };
    await this.prisma.db.$transaction([
      this.prisma.db.systemFeature.upsert({ where: { featureKey: PREDICTION_FEATURE_KEY }, create: { featureKey: PREDICTION_FEATURE_KEY, ...data }, update: data }),
      this.prisma.db.auditEvent.create({
        data: { actorId, eventType: "FEATURE_MODE_CHANGED", objectType: "system_feature", objectId: PREDICTION_FEATURE_KEY, metadata: { mode: input.mode, institutionApproved: approved, reason: data.changeReason } },
      }),
    ]);
    return this.getPredictionStatus();
  }

  private async readStored(): Promise<StoredPredictionSetting | null> {
    if (!this.prisma.enabled) return null;
    try {
      const row = await this.prisma.db.systemFeature.findUnique({ where: { featureKey: PREDICTION_FEATURE_KEY }, include: { changedBy: { select: { fullName: true } } } });
      return row ? { mode: row.mode, institutionApproved: row.institutionApproved, changeReason: row.changeReason, changedAt: row.changedAt, changedByName: row.changedBy?.fullName ?? null } : null;
    } catch {
      return null; // Si la base falla, rige el entorno: el módulo no se habilita por error.
    }
  }
}
