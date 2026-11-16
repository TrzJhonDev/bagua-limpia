import { isIncidentPhotoFile, resetSteps } from "./reset-development-plan";

const order = (keepCitizens: boolean) => resetSteps({ keepCitizens }).map((step) => step.model);

describe("resetSteps", () => {
  // [hija, madre]: la hija debe borrarse antes porque tiene una clave foránea hacia la madre.
  const dependencies: [string, string][] = [
    ["lessonLearned", "intervention"],
    ["intervention", "incident"],
    ["incidentAssignment", "incident"],
    ["incidentHistory", "incident"],
    ["evidence", "incident"],
    ["incidentSubmissionRequest", "incident"],
    ["incident", "citizen"],
    ["intervention", "worker"],
    ["incidentAssignment", "worker"],
    ["incidentHistory", "worker"],
    ["incident", "worker"],
    ["legalAcceptance", "citizen"],
    ["legalAcceptance", "worker"],
    ["authSession", "citizen"],
    ["authSession", "worker"],
    ["workerInvitation", "worker"],
    ["auditEvent", "worker"],
  ];

  it("borra siempre lo que depende de otra tabla antes que la tabla de la que depende", () => {
    const steps = order(false);
    for (const [child, parent] of dependencies) {
      expect(steps.indexOf(child)).toBeGreaterThanOrEqual(0);
      expect(steps.indexOf(parent)).toBeGreaterThanOrEqual(0);
      expect(steps.indexOf(child)).toBeLessThan(steps.indexOf(parent));
    }
  });

  it("las cuentas del personal se borran al final", () => {
    expect(order(false).at(-1)).toBe("worker");
    expect(order(true).at(-1)).toBe("worker");
  });

  it("nunca incluye el catálogo del sistema", () => {
    for (const keepCitizens of [true, false]) {
      for (const protectedModel of ["role", "category", "sector", "systemFeature", "modelVersion"]) {
        expect(order(keepCitizens)).not.toContain(protectedModel);
      }
    }
  });

  it("con --mantener-ciudadanos conserva sus cuentas y sus aceptaciones, y borra solo lo del personal", () => {
    const kept = resetSteps({ keepCitizens: true });
    expect(kept.map((step) => step.model)).not.toContain("citizen");
    expect(kept.find((step) => step.model === "authSession")?.where).toEqual({ workerId: { not: null } });
    expect(kept.find((step) => step.model === "legalAcceptance")?.where).toEqual({ workerId: { not: null } });

    const all = resetSteps({ keepCitizens: false });
    expect(all.map((step) => step.model)).toContain("citizen");
    expect(all.find((step) => step.model === "authSession")?.where).toBeUndefined();
  });
});

describe("isIncidentPhotoFile", () => {
  it("solo reconoce las fotografías que crea el almacenamiento y respeta cualquier otro archivo", () => {
    expect(isIncidentPhotoFile("6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b.jpg")).toBe(true);
    expect(isIncidentPhotoFile("6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b.webp")).toBe(true);
    for (const name of ["notas.txt", "foto.jpg", "6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b.pdf", "../6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b.jpg"]) {
      expect(isIncidentPhotoFile(name)).toBe(false);
    }
  });
});
