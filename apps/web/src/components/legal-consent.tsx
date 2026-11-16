"use client";

import { FlaskConical } from "lucide-react";
import type { LegalDocumentView } from "./citizen-account-state";

const acceptanceLabels: Record<string, string> = {
  "citizen-terms": "He leído y acepto los términos de uso.",
  "citizen-privacy": "Autorizo el tratamiento de mis datos personales según el aviso de privacidad.",
  "staff-terms": "He leído y acepto los compromisos del personal municipal.",
};

// Muestra los documentos legales (desplegables) y una casilla, sin marcar, por cada uno.
export function LegalConsent({
  documents,
  acceptedKeys,
  onToggle,
  disabled,
}: {
  documents: readonly LegalDocumentView[];
  acceptedKeys: readonly string[];
  onToggle: (key: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="legal-consent">
      {documents.some((document) => document.draft) ? (
        <p className="identity-simulated" role="note">
          <FlaskConical size={16} aria-hidden="true" />
          <span><strong>Textos en borrador.</strong> Aún deben ser revisados por la asesoría legal de la municipalidad; los datos entre corchetes están por completar.</span>
        </p>
      ) : null}
      {documents.map((document) => (
        <div className="legal-document" key={document.key}>
          <details>
            <summary>Leer: {document.title}</summary>
            <div className="legal-text">
              {document.sections.map((section) => (
                <section key={section.heading}>
                  <h4>{section.heading}</h4>
                  {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                </section>
              ))}
              <small>Versión {document.version}</small>
            </div>
          </details>
          <label className="legal-accept">
            <input type="checkbox" checked={acceptedKeys.includes(document.key)} onChange={() => onToggle(document.key)} disabled={disabled} />
            <span>{acceptanceLabels[document.key] ?? `Acepto: ${document.title}.`}</span>
          </label>
        </div>
      ))}
    </div>
  );
}
