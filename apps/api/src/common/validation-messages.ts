import { BadRequestException, type ValidationError } from "@nestjs/common";

// Nombre de cada campo tal como se lo dice la persona (con su artículo).
const FIELD_LABELS: Record<string, string> = {
  description: "La descripción",
  categoryId: "La categoría",
  location: "La ubicación",
  latitude: "La latitud",
  longitude: "La longitud",
  addressReference: "La referencia del lugar",
  publicObservation: "El mensaje para el ciudadano",
  internalObservation: "La nota interna",
  observation: "La observación",
  action: "La acción realizada",
  result: "El resultado",
  performedAt: "La fecha de la atención",
  workerId: "La persona",
  note: "La nota",
  status: "El estado",
  statuses: "Los estados",
  role: "El rol",
  fullName: "El nombre",
  name: "El nombre",
  source: "El canal de entrada",
  dni: "El DNI",
  pin: "El PIN",
  code: "El código",
  checkDigit: "El dígito verificador",
  password: "La contraseña",
  search: "La búsqueda",
  from: "La fecha inicial",
  to: "La fecha final",
  active: "El estado de la cuenta",
  identityChecked: "La confirmación de identidad",
};

function labelOf(property: string) {
  return FIELD_LABELS[property] ?? `El campo «${property}»`;
}

// Concuerda el adjetivo con el artículo del campo: «La categoría no es válida», «El DNI no es válido», «Los estados no son válidos».
function agree(label: string, stem: string) {
  const feminine = /^La[s]? /.test(label);
  const plural = /^(Los|Las) /.test(label);
  return `${stem}${feminine ? "a" : "o"}${plural ? "s" : ""}`;
}
function must(label: string) {
  return /^(Los|Las) /.test(label) ? "deben" : "debe";
}
function be(label: string) {
  return /^(Los|Las) /.test(label) ? "son" : "es";
}

// Traduce un mensaje predeterminado de class-validator. Los mensajes que el equipo ya escribió en español
// (los que no empiezan por el nombre del campo) se dejan tal cual.
export function translateValidationMessage(property: string, message: string): string {
  if (!message.startsWith(`${property} `)) return message;
  const label = labelOf(property);
  let match: RegExpMatchArray | null;
  if ((match = message.match(/must be longer than or equal to (\d+) characters?/))) return `${label} ${must(label)} tener al menos ${match[1]} caracteres.`;
  if ((match = message.match(/must be shorter than or equal to (\d+) characters?/))) return `${label} no puede superar los ${match[1]} caracteres.`;
  if ((match = message.match(/must not be greater than (-?[\d.]+)/))) return `${label} no puede ser mayor que ${match[1]}.`;
  if ((match = message.match(/must not be less than (-?[\d.]+)/))) return `${label} no puede ser menor que ${match[1]}.`;
  if ((match = message.match(/must contain no more than (\d+) elements/))) return `${label} admite como máximo ${match[1]} elementos.`;
  if (/should not be empty|should not be null or undefined/.test(message)) return `${label} ${be(label)} ${agree(label, "obligatori")}.`;
  if (/must be a UUID/.test(message)) return `${label} no ${be(label)} ${agree(label, "válid")}.`;
  if (/must be one of the following values|must be a valid enum value/.test(message)) return `${label} no tiene un valor permitido.`;
  if (/must be a string/.test(message)) return `${label} ${must(label)} ser texto.`;
  if (/must be a number/.test(message)) return `${label} ${must(label)} ser un número.`;
  if (/must be a boolean/.test(message)) return `${label} ${must(label)} ser sí o no.`;
  if (/must be an array/.test(message)) return `${label} ${must(label)} ser una lista.`;
  if (/ISO 8601|must be a valid date|must be a Date/.test(message)) return `${label} no ${be(label)} una fecha válida.`;
  if (/must be equal to/.test(message)) return `${label} no tiene el valor esperado.`;
  return `${label} no ${be(label)} ${agree(label, "válid")}.`;
}

function collect(errors: readonly ValidationError[], parentPath = ""): string[] {
  const messages: string[] = [];
  for (const error of errors) {
    const path = parentPath ? `${parentPath}.${error.property}` : error.property;
    for (const [key, message] of Object.entries(error.constraints ?? {})) {
      // Campo no declarado en el DTO (whitelist + forbidNonWhitelisted).
      messages.push(key === "whitelistValidation" ? `No se admite el campo «${path}».` : translateValidationMessage(error.property, message));
    }
    if (error.children?.length) messages.push(...collect(error.children, path));
  }
  return messages;
}

// Para ValidationPipe({ exceptionFactory }): mismos errores 400, pero en español y sin repetidos.
export function spanishValidationException(errors: ValidationError[]) {
  return new BadRequestException([...new Set(collect(errors))]);
}
