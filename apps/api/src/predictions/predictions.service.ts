import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { IncidentStatus } from "../generated/prisma/client";
import { FeatureFlagsService } from "../feature-flags/feature-flags.service";
import { BAGUA_URBAN_SERVICE_AREA } from "../incidents/location-policy";
import { PrismaService } from "../prisma/prisma.service";
import { parseSectorBoundary, recentWeekKeys, summarizeMetrics, weeklyHistory } from "./prediction-view";

const HISTORY_WEEKS = 12;
const OPEN_STATUSES: IncidentStatus[] = [IncidentStatus.REPORTED, IncidentStatus.VERIFIED, IncidentStatus.IN_PROGRESS, IncidentStatus.REOPENED];

const MAP_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

@Injectable()
export class PredictionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly flags: FeatureFlagsService,
    private readonly config: ConfigService,
  ) {}

  private mapConfig() {
    return {
      serviceArea: BAGUA_URBAN_SERVICE_AREA,
      map: {
        tileUrl: this.config.get<string>("MAP_TILE_URL", "https://tile.openstreetmap.org/{z}/{x}/{y}.png"),
        attribution: MAP_ATTRIBUTION,
        maxZoom: 19,
      },
    };
  }

  async overview(modelId?: string, now: Date = new Date()) {
    const feature = await this.flags.getPredictionStatus();
    if (!feature.available) {
      return { feature, ...this.mapConfig(), weekKeys: [], target: null, model: null, versions: [], importance: [], metrics: null, sectors: [] };
    }

    // En modo descriptivo solo se muestra lo ocurrido; las probabilidades requieren el modo predictivo.
    const predictive = feature.effectiveMode === "predictive";
    const weekKeys = recentWeekKeys(now, HISTORY_WEEKS);
    const since = new Date(`${weekKeys[0]}T05:00:00Z`);

    const [sectors, incidents, versions] = await Promise.all([
      this.prisma.db.sector.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
      this.prisma.db.incident.findMany({
        where: { sectorId: { not: null }, status: { not: IncidentStatus.REJECTED }, createdAt: { gte: since } },
        select: { sectorId: true, createdAt: true },
      }),
      predictive
        ? this.prisma.db.modelVersion.findMany({ orderBy: { createdAt: "desc" }, take: 20, include: { approvedBy: { select: { fullName: true } } } })
        : Promise.resolve([]),
    ]);

    const requested = modelId ? versions.find((version) => version.id === modelId) : undefined;
    if (predictive && modelId && !requested) throw new NotFoundException("La versión del modelo no existe.");
    const selected = predictive ? (requested ?? versions.find((version) => version.active) ?? versions[0] ?? null) : null;

    const predictions = selected ? await this.prisma.db.prediction.findMany({ where: { modelVersionId: selected.id } }) : [];
    const bySector = new Map(predictions.map((prediction) => [prediction.sectorId, prediction]));
    const history = weeklyHistory(incidents, weekKeys);
    const metrics = selected && typeof selected.metrics === "object" && selected.metrics !== null && !Array.isArray(selected.metrics)
      ? (selected.metrics as Record<string, unknown>)
      : null;
    const first = predictions[0];
    const targetIndex = first ? weekKeys.indexOf(first.targetStartedAt.toISOString().slice(0, 10)) : -1;
    // La semana objetivo se considera cerrada cuando terminó en hora de Lima (domingo 23:59).
    const targetClosed = first ? now.getTime() >= first.targetEndedAt.getTime() + 86_400_000 + 5 * 3_600_000 : false;

    return {
      feature,
      ...this.mapConfig(),
      weekKeys,
      targetClosed,
      target: first ? { start: first.targetStartedAt.toISOString().slice(0, 10), end: first.targetEndedAt.toISOString().slice(0, 10) } : null,
      model: selected
        ? {
            id: selected.id,
            version: selected.version,
            algorithm: selected.algorithm,
            trainedFrom: selected.trainingStartedAt.toISOString(),
            trainedTo: selected.trainingEndedAt.toISOString(),
            createdAt: selected.createdAt.toISOString(),
            active: selected.active,
            approvedAt: selected.approvedAt?.toISOString() ?? null,
            approvedBy: selected.approvedBy?.fullName ?? null,
            ...summarizeMetrics(selected.metrics),
          }
        : null,
      versions: versions.map((version) => ({
        id: version.id,
        version: version.version,
        algorithm: version.algorithm,
        createdAt: version.createdAt.toISOString(),
        active: version.active,
        approvedAt: version.approvedAt?.toISOString() ?? null,
        ...summarizeMetrics(version.metrics),
      })),
      importance: Array.isArray(metrics?.importancia_factores) ? metrics.importancia_factores : [],
      metrics: metrics
        ? {
            objective: metrics.objetivo ?? null,
            partition: metrics.particion ?? null,
            models: metrics.modelos ?? null,
            randomForestSearch: Array.isArray(metrics.busqueda_random_forest) ? metrics.busqueda_random_forest : [],
            chosenName: typeof metrics.modelo_elegido === "string" ? metrics.modelo_elegido : null,
            warning: metrics.advertencia ?? null,
            usedIncidents: metrics.incidencias_usadas ?? null,
          }
        : null,
      sectors: sectors.map((sector) => {
        const geometry = parseSectorBoundary(sector.boundary);
        const prediction = bySector.get(sector.id);
        return {
          id: sector.id,
          name: sector.name,
          code: geometry.code,
          isSynthetic: sector.isSynthetic,
          ring: geometry.ring,
          poiCounts: geometry.poiCounts,
          history: history.get(sector.id) ?? new Array<number>(weekKeys.length).fill(0),
          // Incidencias ya ocurridas en la semana predicha, para contrastar lo previsto con lo real.
          actual: targetIndex >= 0 ? (history.get(sector.id)?.[targetIndex] ?? 0) : null,
          probability: prediction ? Number(prediction.probability) : null,
          riskLevel: prediction?.riskLevel ?? null,
          factors: prediction && Array.isArray(prediction.associatedFactors) ? prediction.associatedFactors : [],
        };
      }),
    };
  }

  /** Vista descriptiva por sector (no depende de la predicción): volumen, abiertas y puntos de interés. */
  async sectors(now: Date = new Date()) {
    const since90 = new Date(now.getTime() - 90 * 86_400_000);
    const notRejected = { sectorId: { not: null }, status: { not: IncidentStatus.REJECTED } } as const;
    const [sectors, totals, recent, open, risk] = await Promise.all([
      this.prisma.db.sector.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
      this.prisma.db.incident.groupBy({ by: ["sectorId"], where: notRejected, _count: { _all: true } }),
      this.prisma.db.incident.groupBy({ by: ["sectorId"], where: { ...notRejected, createdAt: { gte: since90 } }, _count: { _all: true } }),
      this.prisma.db.incident.groupBy({ by: ["sectorId"], where: { sectorId: { not: null }, status: { in: OPEN_STATUSES } }, _count: { _all: true } }),
      this.currentRisk(),
    ]);
    const count = (rows: { sectorId: string | null; _count: { _all: number } }[]) => new Map(rows.map((row) => [row.sectorId, row._count._all]));
    const totalBy = count(totals);
    const recentBy = count(recent);
    const openBy = count(open);
    return {
      feature: await this.flags.getPredictionStatus(),
      sectors: sectors.map((sector) => {
        const geometry = parseSectorBoundary(sector.boundary);
        const prediction = risk.get(sector.id);
        return {
          id: sector.id,
          name: sector.name,
          code: geometry.code,
          isSynthetic: sector.isSynthetic,
          note: geometry.note,
          poiCounts: geometry.poiCounts,
          pois: geometry.pois,
          total: totalBy.get(sector.id) ?? 0,
          last90Days: recentBy.get(sector.id) ?? 0,
          open: openBy.get(sector.id) ?? 0,
          riskLevel: prediction?.riskLevel ?? null,
          probability: prediction?.probability ?? null,
        };
      }),
    };
  }

  private async currentRisk() {
    const result = new Map<string, { riskLevel: string; probability: number }>();
    if ((await this.flags.getPredictionStatus()).effectiveMode !== "predictive") return result;
    const version = (await this.prisma.db.modelVersion.findFirst({ where: { active: true } })) ?? (await this.prisma.db.modelVersion.findFirst({ orderBy: { createdAt: "desc" } }));
    if (!version) return result;
    const predictions = await this.prisma.db.prediction.findMany({ where: { modelVersionId: version.id } });
    for (const prediction of predictions) result.set(prediction.sectorId, { riskLevel: prediction.riskLevel, probability: Number(prediction.probability) });
    return result;
  }

  /** Una persona aprueba una versión: queda activa y las demás dejan de estarlo. Nunca se activa sola. */
  async approve(actorId: string, modelId: string) {
    if ((await this.flags.getPredictionStatus()).effectiveMode !== "predictive") throw new ConflictException("El módulo predictivo no está activado.");
    const version = await this.prisma.db.modelVersion.findUnique({ where: { id: modelId } });
    if (!version) throw new NotFoundException("La versión del modelo no existe.");
    if (version.active) throw new ConflictException("Esta versión ya está activa.");
    const approvedAt = new Date();
    await this.prisma.db.$transaction([
      this.prisma.db.modelVersion.updateMany({ where: { active: true }, data: { active: false } }),
      this.prisma.db.modelVersion.update({ where: { id: modelId }, data: { active: true, approvedById: actorId, approvedAt } }),
      this.prisma.db.auditEvent.create({
        data: { actorId, eventType: "PREDICTION_MODEL_APPROVED", objectType: "model_version", objectId: modelId, metadata: { version: version.version, algorithm: version.algorithm } },
      }),
    ]);
    return { id: modelId, version: version.version, active: true, approvedAt: approvedAt.toISOString() };
  }
}
