import { createHash } from "node:crypto";

export type LegalDocumentKey = "citizen-terms" | "citizen-privacy" | "staff-terms";
export type LegalSection = { heading: string; paragraphs: readonly string[] };
export type LegalDocument = {
  key: LegalDocumentKey;
  // Al cambiar el texto se cambia la versión: todas las personas deben aceptarlo de nuevo.
  version: string;
  title: string;
  // Un borrador no puede usarse en producción: la asesoría legal de la municipalidad debe revisarlo.
  draft: boolean;
  sections: readonly LegalSection[];
};

// Documentos que debe aceptar toda persona antes de crear una cuenta ciudadana.
export const CITIZEN_LEGAL_KEYS: readonly LegalDocumentKey[] = ["citizen-terms", "citizen-privacy"];

// Documento que debe aceptar el personal municipal al activar su cuenta.
export const STAFF_LEGAL_KEYS: readonly LegalDocumentKey[] = ["staff-terms"];

// Los textos entre corchetes son datos que la municipalidad debe completar. Hasta entonces son BORRADORES.
export const LEGAL_DOCUMENTS: Readonly<Record<LegalDocumentKey, LegalDocument>> = {
  "staff-terms": {
    key: "staff-terms",
    version: "2026-11-16",
    title: "Compromisos del personal municipal",
    draft: true,
    sections: [
      {
        heading: "Para qué sirve tu cuenta",
        paragraphs: [
          "Tu cuenta es personal e intransferible. Sirve para gestionar las incidencias de limpieza pública de la Municipalidad Provincial de Bagua según el rol que se te asignó.",
        ],
      },
      {
        heading: "Confidencialidad",
        paragraphs: [
          "Los reportes, fotografías, ubicaciones y demás datos que veas en la plataforma pertenecen a la municipalidad y a la ciudadanía. Úsalos solo para tu trabajo: no los copies, difundas ni compartas fuera del servicio.",
        ],
      },
      {
        heading: "Uso aceptable",
        paragraphs: [
          "No compartas tu contraseña ni tu código de activación, y no uses la cuenta de otra persona.",
          "Registra solo información veraz sobre los reportes y la atención realizada. No cambies un estado ni cierres una incidencia sin haber realizado o verificado el trabajo.",
        ],
      },
      {
        heading: "Registro y supervisión",
        paragraphs: ["Tus acciones en la plataforma quedan registradas (qué cambiaste y cuándo) y pueden ser revisadas por la municipalidad."],
      },
      {
        heading: "Tus datos personales",
        paragraphs: [
          "Tratamos tu nombre, tu DNI (guardado solo de forma protegida), tu rol y el registro de tus acciones para gestionar tu acceso y auditar la operación, conforme a la Ley N.° 29733, Ley de Protección de Datos Personales.",
          "[Responsable del banco de datos, plazo de conservación y canal para ejercer tus derechos por definir por la municipalidad.]",
        ],
      },
      {
        heading: "Incumplimiento",
        paragraphs: ["El incumplimiento de estos compromisos puede dar lugar a la desactivación de tu cuenta y a las medidas que correspondan según las normas de la municipalidad."],
      },
      {
        heading: "Cambios",
        paragraphs: ["Si estos compromisos cambian, se te pedirá aceptarlos de nuevo."],
      },
    ],
  },
  "citizen-terms": {
    key: "citizen-terms",
    version: "2026-11-16",
    title: "Términos de uso del portal ciudadano",
    draft: true,
    sections: [
      {
        heading: "Qué es Bagua Limpia",
        paragraphs: [
          "Bagua Limpia es la plataforma de la Municipalidad Provincial de Bagua para reportar incidencias de limpieza pública y consultar cómo avanza su atención.",
          "No es un servicio de emergencias. Si existe un riesgo inmediato para la salud o la seguridad de las personas, comunícate con las autoridades correspondientes.",
        ],
      },
      {
        heading: "Tu cuenta y tu PIN",
        paragraphs: [
          "Para crear tu cuenta validamos tu DNI y eliges un PIN de 6 números. Con tu DNI y tu PIN ingresas y consultas tus reportes.",
          "Tu PIN es personal. No lo compartas ni lo anotes donde otras personas puedan verlo. Lo que se registre con tu cuenta se considera hecho por ti.",
          "Si olvidas tu PIN o crees que otra persona lo conoce, comunícate con la municipalidad. [Procedimiento de restablecimiento por definir.]",
        ],
      },
      {
        heading: "Cómo debes usar el servicio",
        paragraphs: [
          "Reporta solo incidencias reales de limpieza pública, con información verdadera y una ubicación correcta.",
          "No registres reportes falsos, repetidos a propósito, ofensivos o que no correspondan al servicio.",
          "No incluyas en la descripción nombres, teléfonos, DNI ni otros datos personales de terceros. Evita fotografías donde se reconozca a personas o se lean placas de vehículos.",
          "No intentes ingresar con la cuenta de otra persona, saltarte los límites de seguridad ni afectar el funcionamiento del servicio.",
        ],
      },
      {
        heading: "Qué hace la municipalidad con tu reporte",
        paragraphs: [
          "El personal municipal revisa tu reporte, lo verifica, lo asigna y registra su atención. Puede rechazarlo, indicando el motivo, si no corresponde al servicio.",
          "Verás los avances en el seguimiento de tu reporte. Los plazos dependen de la disponibilidad operativa y no están garantizados.",
        ],
      },
      {
        heading: "Uso indebido",
        paragraphs: ["La municipalidad podrá limitar o suspender las cuentas usadas para registrar reportes falsos, ofensivos o abusivos."],
      },
      {
        heading: "Cambios en estos términos",
        paragraphs: ["Si estos términos cambian, se te pedirá aceptarlos de nuevo antes de registrar nuevas incidencias."],
      },
      {
        heading: "Contacto",
        paragraphs: ["[Datos de contacto de la Municipalidad Provincial de Bagua por completar.]"],
      },
    ],
  },
  "citizen-privacy": {
    key: "citizen-privacy",
    version: "2026-11-16",
    title: "Aviso de privacidad y consentimiento de datos personales",
    draft: true,
    sections: [
      {
        heading: "Quién es responsable de tus datos",
        paragraphs: [
          "La Municipalidad Provincial de Bagua es la responsable del tratamiento de tus datos personales, conforme a la Ley N.° 29733, Ley de Protección de Datos Personales.",
          "[Dirección, canal de contacto y datos del banco de datos personales por completar; confirmar su registro ante la Autoridad Nacional de Protección de Datos Personales.]",
        ],
      },
      {
        heading: "Qué datos tratamos",
        paragraphs: [
          "Tu número de DNI, que se usa para validar tu identidad y reconocer tu cuenta. Se guarda solo de forma protegida: la base de datos no almacena el número de DNI como texto legible.",
          "Tu PIN, que se guarda solo de forma protegida.",
          "El contenido de tus reportes: tipo de incidencia, descripción, referencia, ubicación marcada en el mapa y, si la agregas, una fotografía.",
          "La fecha en que se validó tu DNI y el servicio con el que se validó, las fechas y estados de cada reporte y la versión de estos documentos que aceptaste.",
          "Tu dirección IP, solo de forma protegida, para detectar intentos de acceso abusivos.",
          "No guardamos tu nombre ni otros datos que devuelva el servicio de validación de identidad.",
        ],
      },
      {
        heading: "Para qué usamos tus datos",
        paragraphs: [
          "Validar tu DNI y proteger tu cuenta.",
          "Registrar, verificar y atender tus reportes, y mostrarte su avance.",
          "Elaborar estadísticas y mejorar el servicio de limpieza pública, por ejemplo identificar las zonas con más reportes. Estos análisis no muestran tu identidad.",
          "En el futuro, y solo si la municipalidad lo aprueba, preparar análisis de tendencias con datos sin identificación personal.",
        ],
      },
      {
        heading: "Quién puede ver tus datos",
        paragraphs: [
          "El personal municipal autorizado ve el contenido de los reportes que atiende, pero no tu número de DNI.",
          "Para validar tu DNI se envía únicamente ese número a un servicio externo de identidad. Cuando esté habilitado será RENIEC, mediante la Plataforma de Interoperabilidad del Estado (PIDE); durante las pruebas del sistema se puede usar un servicio de consulta de terceros.",
          "No vendemos ni cedemos tus datos a terceros con fines comerciales.",
        ],
      },
      {
        heading: "Cuánto tiempo los conservamos",
        paragraphs: ["[Plazo de conservación por definir por la municipalidad.]"],
      },
      {
        heading: "Tus derechos",
        paragraphs: [
          "Puedes solicitar el acceso a tus datos, su rectificación y su cancelación, y oponerte a su tratamiento (derechos ARCO).",
          "[Canal y procedimiento para ejercerlos por definir por la municipalidad.]",
        ],
      },
      {
        heading: "Tu consentimiento",
        paragraphs: [
          "Al marcar la casilla de aceptación autorizas, de forma previa, informada, expresa e inequívoca, el tratamiento de tus datos personales descrito en este aviso.",
          "Si no lo aceptas, no podrás crear una cuenta ni registrar incidencias.",
        ],
      },
    ],
  },
};

// Huella SHA-256 del texto exacto de un documento: permite demostrar después qué texto se aceptó.
export function legalDocumentSha256(document: LegalDocument) {
  return createHash("sha256")
    .update(JSON.stringify({ key: document.key, version: document.version, title: document.title, sections: document.sections }))
    .digest("hex");
}

export function citizenLegalDocuments(documents: Readonly<Record<LegalDocumentKey, LegalDocument>> = LEGAL_DOCUMENTS) {
  return CITIZEN_LEGAL_KEYS.map((key) => {
    const document = documents[key];
    return { ...document, sha256: legalDocumentSha256(document) };
  });
}

export function staffLegalDocuments(documents: Readonly<Record<LegalDocumentKey, LegalDocument>> = LEGAL_DOCUMENTS) {
  return STAFF_LEGAL_KEYS.map((key) => {
    const document = documents[key];
    return { ...document, sha256: legalDocumentSha256(document) };
  });
}

// En producción no se admiten borradores: deben ser revisados por la asesoría legal de la municipalidad.
export function assertLegalDocumentsReady(
  nodeEnvironment: string | undefined,
  documents: Readonly<Record<LegalDocumentKey, LegalDocument>> = LEGAL_DOCUMENTS,
) {
  if (nodeEnvironment !== "production") return;
  const drafts = Object.values(documents).filter((document) => document.draft).map((document) => document.key);
  if (drafts.length > 0) {
    throw new Error(
      `Los documentos legales siguen en borrador (${drafts.join(", ")}). Deben ser revisados por la asesoría legal de la municipalidad y publicarse con una versión nueva y draft=false antes de producción.`,
    );
  }
}
