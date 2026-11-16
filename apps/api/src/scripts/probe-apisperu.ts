import { resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { config as loadEnvironment } from "dotenv";

// Comando de prueba para comprobar cómo responde apisperu.com con TU cuenta.
// NO muestra valores: solo el estado HTTP, los nombres de los campos, su tipo y su longitud, y si el
// dígito verificador devuelto coincide con el que escribas (sí/no, sin revelarlo).
// Uso (en una terminal): pnpm --filter @bagua-limpia/api auth:probe-apisperu
// Gasta 1 de las 1000 consultas mensuales. Usa tu propio DNI: no consultes datos de otras personas.

loadEnvironment({ path: resolve(process.cwd(), "../../.env") });

// Oculta números largos (posibles DNI) en los mensajes de error del proveedor.
function mask(text: string) {
  return text.replace(/\d{6,}/g, "********").slice(0, 200);
}

function describe(value: unknown): string {
  if (value === null) return "nulo";
  if (Array.isArray(value)) return `lista de ${value.length} elemento(s)`;
  if (typeof value === "string") return `texto de ${value.length} carácter(es)`;
  return typeof value;
}

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Este comando no puede ejecutarse con NODE_ENV=production.");
  const token = process.env.APISPERU_TOKEN?.trim();
  if (!token) throw new Error("Falta APISPERU_TOKEN en el .env de la raíz.");
  const baseUrl = (process.env.APISPERU_BASE_URL?.trim() || "https://dniruc.apisperu.com").replace(/\/$/, "");

  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const dni = (await prompt.question("DNI a consultar (8 dígitos; usa el tuyo): ")).trim();
  const typedDigit = (await prompt.question("Dígito verificador impreso en ese DNI (Enter para omitir): ")).trim().toUpperCase();
  prompt.close();
  if (!/^\d{8}$/.test(dni)) throw new Error("El DNI debe tener exactamente 8 dígitos.");

  const response = await fetch(`${baseUrl}/api/v1/dni/${dni}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  console.log(`\nHTTP ${response.status} · ${response.headers.get("content-type") ?? "sin tipo de contenido"}`);
  for (const header of ["x-ratelimit-limit", "x-ratelimit-remaining", "retry-after"]) {
    const value = response.headers.get(header);
    if (value) console.log(`Cabecera ${header}: ${value}`);
  }

  const raw = await response.text();
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    console.log(`La respuesta no es JSON (${raw.length} caracteres).`);
    return;
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    console.log(`JSON de tipo: ${describe(body)}`);
    return;
  }

  const record = body as Record<string, unknown>;
  console.log("\nCampos de la respuesta (sin valores):");
  for (const [key, value] of Object.entries(record)) {
    const isMessage = /^(message|mensaje|error)$/i.test(key) && typeof value === "string";
    const isFlag = key === "success" && typeof value === "boolean";
    console.log(`  - ${key}: ${describe(value)}${isFlag ? ` = ${value}` : ""}${isMessage ? ` → «${mask(value)}»` : ""}`);
  }

  if ("codVerifica" in record || "codVerificaLetra" in record) {
    const number = String(record.codVerifica ?? "").trim().toUpperCase();
    const letter = String(record.codVerificaLetra ?? "").trim().toUpperCase();
    console.log(`\ncodVerifica: ${describe(record.codVerifica)} · ¿es un solo dígito numérico?: ${/^\d$/.test(number) ? "sí" : "no"}`);
    console.log(`codVerificaLetra: ${describe(record.codVerificaLetra)} · ¿es una sola letra?: ${/^[A-Z]$/.test(letter) ? "sí" : "no"}`);
    if (typedDigit) {
      console.log(`¿lo que escribiste coincide con codVerifica (número)?: ${number === typedDigit ? "sí" : "no"}`);
      console.log(`¿lo que escribiste coincide con codVerificaLetra (letra)?: ${letter === typedDigit ? "sí" : "no"}`);
    }
  } else if (response.ok) {
    console.log("\nLa respuesta NO incluye codVerifica ni codVerificaLetra.");
  }
  if ("dni" in record) {
    console.log(`¿el campo dni devuelto coincide con el consultado?: ${String(record.dni).padStart(8, "0") === dni ? "sí" : "no"}`);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "No fue posible completar la prueba.");
  process.exitCode = 1;
});
