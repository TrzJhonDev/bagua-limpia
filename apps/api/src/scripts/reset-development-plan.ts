export type ResetOptions = { keepCitizens: boolean };

export type ResetStep = {
  label: string;
  // Nombre del modelo en el cliente de Prisma.
  model: string;
  where?: Record<string, unknown>;
};

/**
 * Pasos de la limpieza de datos de desarrollo, en el orden en que deben borrarse: primero lo que depende de otras
 * tablas y al final las cuentas. NUNCA incluye el catálogo (roles, categorías, sectores, configuración del sistema).
 */
export function resetSteps(options: ResetOptions): ResetStep[] {
  const steps: ResetStep[] = [
    { label: "Lecciones aprendidas", model: "lessonLearned" },
    { label: "Atenciones", model: "intervention" },
    { label: "Asignaciones", model: "incidentAssignment" },
    { label: "Historial de incidencias", model: "incidentHistory" },
    { label: "Evidencias (fotografías)", model: "evidence" },
    { label: "Solicitudes de envío", model: "incidentSubmissionRequest" },
    { label: "Predicciones", model: "prediction" },
    { label: "Incidencias", model: "incident" },
  ];

  if (options.keepCitizens) {
    steps.push(
      { label: "Aceptaciones legales del personal", model: "legalAcceptance", where: { workerId: { not: null } } },
      { label: "Sesiones del personal", model: "authSession", where: { workerId: { not: null } } },
    );
  } else {
    steps.push(
      { label: "Aceptaciones legales", model: "legalAcceptance" },
      { label: "Sesiones", model: "authSession" },
    );
  }

  steps.push(
    { label: "Códigos de activación del personal", model: "workerInvitation" },
    { label: "Intentos de acceso", model: "authAttempt" },
    { label: "Auditoría", model: "auditEvent" },
  );
  if (!options.keepCitizens) steps.push({ label: "Cuentas ciudadanas", model: "citizen" });
  steps.push({ label: "Cuentas del personal", model: "worker" });
  return steps;
}

// Archivos de fotografías que crea IncidentPhotoStorage: <uuid>.<jpg|png|webp>. Cualquier otro archivo se respeta.
export function isIncidentPhotoFile(fileName: string) {
  return /^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(fileName);
}
