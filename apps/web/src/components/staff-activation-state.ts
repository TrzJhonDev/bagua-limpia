export const ACTIVATION_CODE_LENGTH = 10;
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

// Deja solo letras y números en mayúscula: la persona puede escribir o pegar el código con guion o espacios.
export function normalizeCodeInput(value: string) {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

// Muestra el código como ABCDE-FGHJK mientras se escribe.
export function formatCodeInput(value: string) {
  const code = normalizeCodeInput(value).slice(0, ACTIVATION_CODE_LENGTH);
  return code.length > 5 ? `${code.slice(0, 5)}-${code.slice(5)}` : code;
}

export type ActivationDraft = {
  dni: string;
  code: string;
  password: string;
  passwordConfirm: string;
  requiredKeys: readonly string[];
  acceptedKeys: readonly string[];
};

// Primer problema del formulario de activación, o null si se puede enviar. El servidor vuelve a validar todo
// (incluido el código y las reglas de la contraseña): esto solo evita viajes innecesarios.
export function activationError(draft: ActivationDraft) {
  if (!/^\d{8}$/.test(draft.dni)) return "Ingresa tu DNI de 8 dígitos.";
  if (normalizeCodeInput(draft.code).length !== ACTIVATION_CODE_LENGTH) return "El código de activación tiene 10 caracteres.";
  if (draft.password.length < PASSWORD_MIN_LENGTH || draft.password.length > PASSWORD_MAX_LENGTH) {
    return `La contraseña debe tener entre ${PASSWORD_MIN_LENGTH} y ${PASSWORD_MAX_LENGTH} caracteres.`;
  }
  if (draft.password.includes(draft.dni)) return "La contraseña no puede contener tu DNI.";
  if (draft.password !== draft.passwordConfirm) return "Las dos contraseñas no coinciden.";
  if (draft.requiredKeys.some((key) => !draft.acceptedKeys.includes(key))) return "Debes aceptar los compromisos del personal municipal.";
  return null;
}

export type StaffStatus = "active" | "invited" | "invitation-expired" | "deactivated";

export const staffStatusLabels: Record<StaffStatus, string> = {
  active: "Activo",
  invited: "Pendiente de activación",
  "invitation-expired": "Código vencido",
  deactivated: "Desactivado",
};

// Qué acciones tiene sentido ofrecer para una cuenta según su estado.
export function staffActions(status: StaffStatus, isSelf: boolean) {
  if (isSelf) return { canChangeRole: false, canDeactivate: false, canReactivate: false, canIssueCode: false };
  return {
    canChangeRole: status === "active",
    canDeactivate: status === "active" || status === "invited",
    // Una cuenta que nunca se activó no se «reactiva»: necesita un código.
    canReactivate: status === "deactivated",
    canIssueCode: status !== "deactivated",
  };
}
