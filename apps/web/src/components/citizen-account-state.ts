export const PIN_LENGTH = 6;

export type LegalDocumentView = {
  key: string;
  version: string;
  title: string;
  draft: boolean;
  sections: { heading: string; paragraphs: string[] }[];
  sha256: string;
};

export type RegistrationDraft = {
  dni: string;
  checkDigit: string;
  pin: string;
  pinConfirm: string;
  requiredKeys: readonly string[];
  acceptedKeys: readonly string[];
};

export function pinFormatError(pin: string) {
  return new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin) ? null : `El PIN debe tener exactamente ${PIN_LENGTH} números.`;
}

// Primer problema del formulario de registro, o null si se puede enviar. El servidor vuelve a validar todo
// (incluida la fortaleza del PIN y la versión de los documentos): esto solo evita viajes innecesarios.
export function registrationError(draft: RegistrationDraft) {
  if (!/^\d{8}$/.test(draft.dni)) return "Ingresa un DNI válido de 8 dígitos.";
  if (!/^[0-9A-Za-z]$/.test(draft.checkDigit)) return "Escribe el dígito verificador de tu DNI (un número o una letra).";
  const pinError = pinFormatError(draft.pin);
  if (pinError) return pinError;
  if (draft.pin !== draft.pinConfirm) return "Los dos PIN no coinciden.";
  if (draft.requiredKeys.some((key) => !draft.acceptedKeys.includes(key))) {
    return "Debes aceptar los términos de uso y el aviso de privacidad.";
  }
  return null;
}

export function loginError(dni: string, pin: string) {
  if (!/^\d{8}$/.test(dni)) return "Ingresa un DNI válido de 8 dígitos.";
  return pinFormatError(pin);
}

// Envía la versión exacta que la persona leyó: si cambió mientras tanto, el servidor lo rechaza.
export function toAcceptedDocuments(documents: readonly LegalDocumentView[], acceptedKeys: readonly string[]) {
  return documents.filter((document) => acceptedKeys.includes(document.key)).map(({ key, version }) => ({ key, version }));
}

export function toggleKey(keys: readonly string[], key: string) {
  return keys.includes(key) ? keys.filter((item) => item !== key) : [...keys, key];
}
