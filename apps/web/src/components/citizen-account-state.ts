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

// Restablecimiento del PIN: el código lo entrega el personal en ventanilla (10 letras y números, con o sin guion).
const RESET_CODE_PATTERN = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{10}$/;

export function normalizeResetCode(value: string) {
  return value.toUpperCase().replace(/[\s-]/g, "");
}

export type PinResetDraft = { dni: string; code: string; pin: string; pinConfirm: string };

export function pinResetError(draft: PinResetDraft) {
  if (!/^\d{8}$/.test(draft.dni)) return "Ingresa un DNI válido de 8 dígitos.";
  if (!RESET_CODE_PATTERN.test(normalizeResetCode(draft.code))) return "Escribe el código de 10 letras y números que te entregó el personal municipal.";
  const pinError = pinFormatError(draft.pin);
  if (pinError) return pinError;
  if (draft.pin !== draft.pinConfirm) return "Los dos PIN no coinciden.";
  return null;
}

// Formulario del personal: el DNI de la persona y la confirmación de que se comprobó su documento.
export function staffPinResetError(dni: string, identityChecked: boolean) {
  if (!/^\d{8}$/.test(dni)) return "Ingresa un DNI válido de 8 dígitos.";
  if (!identityChecked) return "Confirma que verificaste el DNI de la persona antes de generar el código.";
  return null;
}
