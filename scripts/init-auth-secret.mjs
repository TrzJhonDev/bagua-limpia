import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const envPath = resolve(dirname(fileURLToPath(import.meta.url)), "../.env");
if (!existsSync(envPath)) {
  throw new Error("No se encontró .env en la raíz del proyecto.");
}

const content = readFileSync(envPath, "utf8");
const existing = content.match(/^AUTH_HMAC_SECRET=(.+)$/m)?.[1]?.trim();
if (existing && existing.length >= 32 && !existing.startsWith("replace_with")) {
  console.log("AUTH_HMAC_SECRET ya está configurado; no se modificó.");
  process.exit(0);
}

const secret = randomBytes(48).toString("base64url");
const line = `AUTH_HMAC_SECRET=${secret}`;
const next = /^AUTH_HMAC_SECRET=.*$/m.test(content)
  ? content.replace(/^AUTH_HMAC_SECRET=.*$/m, line)
  : `${content.trimEnd()}\n\n${line}\n`;

writeFileSync(envPath, next, { encoding: "utf8", mode: 0o600 });
console.log("Se generó AUTH_HMAC_SECRET en .env sin mostrar su valor.");
