import { randomInt } from "node:crypto";

// Sin 0, O, 1, I ni L: se leen y se dictan sin confundirse. 31 símbolos ^ 10 posiciones ≈ 8 × 10^14 combinaciones.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const ACTIVATION_CODE_LENGTH = 10;
export const ACTIVATION_CODE_TTL_HOURS = 72;

export function generateActivationCode() {
  let code = "";
  for (let index = 0; index < ACTIVATION_CODE_LENGTH; index += 1) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}

// Acepta el código con minúsculas, espacios o guiones, tal como lo escriba o lo dicte la persona.
export function normalizeActivationCode(value: string) {
  return value.toUpperCase().replace(/[\s-]/g, "");
}

export function isValidActivationCodeFormat(code: string) {
  return new RegExp(`^[${ALPHABET}]{${ACTIVATION_CODE_LENGTH}}$`).test(code);
}

// ABCDE-FGHJK: más fácil de leer y dictar.
export function formatActivationCode(code: string) {
  return `${code.slice(0, 5)}-${code.slice(5)}`;
}
