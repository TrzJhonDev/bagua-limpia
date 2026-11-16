import type { ConfigService } from "@nestjs/config";
import type { PrismaService } from "../prisma/prisma.service";
import {
  assertLegalDocumentsReady,
  citizenLegalDocuments,
  LEGAL_DOCUMENTS,
  legalDocumentSha256,
  type LegalDocument,
  type LegalDocumentKey,
} from "./legal-documents";
import { LegalService } from "./legal.service";

function service(options: { accepted?: string[] } = {}) {
  const createMany = async (args: unknown) => { createManyCalls.push(args); return { count: 2 }; };
  const createManyCalls: unknown[] = [];
  const db = {
    legalAcceptance: {
      findMany: async () => (options.accepted ?? []).map((documentKey) => ({ documentKey })),
      createMany,
    },
  };
  return {
    createManyCalls,
    instance: new LegalService({ enabled: true, db } as unknown as PrismaService, { get: () => "development" } as unknown as ConfigService),
  };
}

const current = () => citizenLegalDocuments().map(({ key, version }) => ({ key, version }));

describe("Documentos legales", () => {
  it("cada documento tiene una huella SHA-256 estable que cambia si cambia el texto", () => {
    const [terms] = citizenLegalDocuments();
    expect(terms?.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(terms?.sha256).toBe(legalDocumentSha256(LEGAL_DOCUMENTS["citizen-terms"]));

    const edited: LegalDocument = { ...LEGAL_DOCUMENTS["citizen-terms"], sections: [{ heading: "Otro", paragraphs: ["Texto distinto."] }] };
    expect(legalDocumentSha256(edited)).not.toBe(terms?.sha256);
  });

  it("exige tanto los términos de uso como el aviso de privacidad", () => {
    expect(citizenLegalDocuments().map((document) => document.key)).toEqual(["citizen-terms", "citizen-privacy"]);
  });

  it("no permite arrancar en producción con documentos en borrador", () => {
    expect(() => assertLegalDocumentsReady("production")).toThrow(/borrador/);
    expect(() => assertLegalDocumentsReady("development")).not.toThrow();

    const approved = Object.fromEntries(
      Object.entries(LEGAL_DOCUMENTS).map(([key, document]) => [key, { ...document, draft: false }]),
    ) as Record<LegalDocumentKey, LegalDocument>;
    expect(() => assertLegalDocumentsReady("production", approved)).not.toThrow();
  });
});

describe("Compromisos del personal", () => {
  it("es un documento aparte, con su huella, que se acepta con su versión vigente", () => {
    const instance = service().instance;
    const staff = instance.getStaffDocuments().documents;
    expect(staff.map((document) => document.key)).toEqual(["staff-terms"]);
    expect(staff[0]?.sha256).toBe(legalDocumentSha256(LEGAL_DOCUMENTS["staff-terms"]));

    const accepted = [{ key: "staff-terms", version: LEGAL_DOCUMENTS["staff-terms"].version }];
    expect(instance.assertStaffAcceptance(accepted).map((item) => item.key)).toEqual(["staff-terms"]);
    expect(() => instance.assertStaffAcceptance([])).toThrow(/compromisos del personal/);
    expect(() => instance.assertStaffAcceptance([{ key: "staff-terms", version: "1999-01-01" }])).toThrow(/cambiaron/);
  });

  it("aceptar los documentos ciudadanos no sirve para el personal, ni al revés", () => {
    const instance = service().instance;
    expect(() => instance.assertStaffAcceptance(current())).toThrow(/Debes aceptar/);
    expect(() => instance.assertCitizenAcceptance([{ key: "staff-terms", version: LEGAL_DOCUMENTS["staff-terms"].version }])).toThrow(/Debes aceptar/);
  });
});

describe("LegalService", () => {
  it("acepta cuando se aceptan todos los documentos en su versión vigente", () => {
    const requirements = service().instance.assertCitizenAcceptance(current());
    expect(requirements.map((item) => item.key)).toEqual(["citizen-terms", "citizen-privacy"]);
    expect(requirements.every((item) => /^[0-9a-f]{64}$/.test(item.sha256))).toBe(true);
  });

  it("rechaza si falta alguno o si la versión cambió mientras la persona leía", () => {
    const { instance } = service();
    expect(() => instance.assertCitizenAcceptance([])).toThrow(/Debes aceptar/);
    expect(() => instance.assertCitizenAcceptance(current().slice(0, 1))).toThrow(/Debes aceptar/);
    expect(() => instance.assertCitizenAcceptance(current().map((item) => ({ ...item, version: "1999-01-01" })))).toThrow(/cambiaron/);
  });

  it("guarda la versión y la huella exactas de lo que se aceptó", async () => {
    const { instance, createManyCalls } = service({ accepted: ["citizen-terms", "citizen-privacy"] });

    const status = await instance.recordCitizenAcceptance("citizen-id", current());

    const args = createManyCalls[0] as { data: { citizenId: string; documentKey: string; version: string; contentSha256: string }[]; skipDuplicates: boolean };
    expect(args.skipDuplicates).toBe(true);
    expect(args.data).toHaveLength(2);
    expect(args.data[0]).toEqual({
      citizenId: "citizen-id",
      documentKey: "citizen-terms",
      version: LEGAL_DOCUMENTS["citizen-terms"].version,
      contentSha256: legalDocumentSha256(LEGAL_DOCUMENTS["citizen-terms"]),
    });
    expect(status.accepted).toBe(true);
  });

  it("informa qué documentos faltan por aceptar", async () => {
    await expect(service({ accepted: ["citizen-terms"] }).instance.getCitizenStatus("citizen-id")).resolves.toEqual({ accepted: false, missing: ["citizen-privacy"] });
    await expect(service({ accepted: [] }).instance.getCitizenStatus("citizen-id")).resolves.toEqual({ accepted: false, missing: ["citizen-terms", "citizen-privacy"] });
  });
});
