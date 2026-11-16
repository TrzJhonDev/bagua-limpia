export const PIN_LENGTH = 6;

const WEAK_PIN_MESSAGE = "Elige un PIN menos obvio: evita números repetidos, consecutivos o que sigan un patrón.";

// PIN que la gente elige con más frecuencia y que no cubren las reglas generales.
const COMMON_PINS = new Set([
  "121212", "123123", "112233", "159753", "147258", "123321", "696969", "101010", "202020",
  "121121", "123654", "111222", "123000", "000123", "100000", "200000", "010203", "102030",
]);

function isRun(pin: string, step: 1 | -1) {
  for (let index = 1; index < pin.length; index += 1) {
    if (Number(pin[index]) - Number(pin[index - 1]) !== step) return false;
  }
  return true;
}

/**
 * Devuelve el motivo por el que un PIN no es aceptable, o null si lo es.
 * El PIN solo tiene un millón de combinaciones, así que se descartan los más fáciles de adivinar
 * (repetidos, consecutivos, patrones, listas comunes y partes del propio DNI).
 */
export function pinProblem(pin: string, dni: string): string | null {
  if (!new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin)) return `El PIN debe tener exactamente ${PIN_LENGTH} números.`;
  if (/^(\d)\1+$/.test(pin)) return WEAK_PIN_MESSAGE;
  if (isRun(pin, 1) || isRun(pin, -1)) return WEAK_PIN_MESSAGE;
  // Bloques repetidos: 121212, 123123.
  if (/^(\d{2})\1\1$/.test(pin) || /^(\d{3})\1$/.test(pin)) return WEAK_PIN_MESSAGE;
  if (COMMON_PINS.has(pin)) return WEAK_PIN_MESSAGE;
  if (dni.includes(pin)) return "El PIN no puede ser una parte de tu DNI.";
  return null;
}
