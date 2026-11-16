import { Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";

/**
 * Contrato que debe cumplir cualquier proveedor de verificación de identidad.
 * Para conectar RENIEC solo hay que implementar esta interfaz y elegirla con
 * IDENTITY_VERIFICATION_PROVIDER; el resto del sistema no cambia.
 */
export type IdentityCheckInput = {
  dni: string;
  // Dígito verificador impreso junto al número del DNI. Se calcula a partir del número, por lo que
  // NO es un secreto: sirve para detectar errores de tipeo, no para probar quién es el titular.
  checkDigit: string;
};

export type IdentityCheckResult = "VERIFIED" | "MISMATCH" | "UNAVAILABLE";

// Resultado de consultar a quién pertenece un DNI. Solo se usa para confirmar a quién se invita al personal;
// el nombre no se guarda salvo como nombre de la cuenta del trabajador.
export type PersonLookup =
  | { status: "FOUND"; fullName: string }
  | { status: "NOT_FOUND" }
  | { status: "UNAVAILABLE" };

export type IdentityProviderName = "disabled" | "simulated" | "apisperu" | "reniec-pide";

/**
 * Qué demuestra realmente el proveedor:
 * - dni-validated: el DNI existe y los datos coinciden con el registro consultado.
 *   No prueba que quien escribe sea el titular (consultas de terceros, simulador).
 * - identity-verified: además prueba la propiedad de la identidad (solo RENIEC con prueba real).
 */
export type IdentityAssurance = "dni-validated" | "identity-verified";

export interface IdentityVerificationProvider {
  // Se guarda en citizens.identity_verification_provider para saber con qué se verificó.
  readonly name: IdentityProviderName;
  // Un proveedor simulado nunca equivale a una verificación real.
  readonly simulated: boolean;
  readonly assurance: IdentityAssurance;
  // Consultas mensuales permitidas por el plan del proveedor; undefined si no hay límite.
  readonly monthlyQuota?: number;
  verify(input: IdentityCheckInput): Promise<IdentityCheckResult>;
  // Opcional: no todos los proveedores devuelven el nombre.
  lookupPerson?(dni: string): Promise<PersonLookup>;
}

export const IDENTITY_PROVIDER = Symbol("IDENTITY_PROVIDER");

// DNI de prueba que simula una caída del proveedor.
export const SIMULATED_UNAVAILABLE_DNI = "99999999";

export function assuranceOf(providerName: string | null): IdentityAssurance {
  return providerName === "reniec-pide" ? "identity-verified" : "dni-validated";
}

/**
 * Proveedor SIMULADO solo para desarrollo y pruebas. No consulta ninguna fuente externa.
 * Regla: el dígito verificador "correcto" es el último dígito del DNI; el DNI 99999999 simula una caída.
 * La configuración impide usarlo con NODE_ENV=production.
 */
@Injectable()
export class SimulatedIdentityProvider implements IdentityVerificationProvider {
  readonly name = "simulated" as const;
  readonly simulated = true;
  readonly assurance = "dni-validated" as const;

  async verify(input: IdentityCheckInput): Promise<IdentityCheckResult> {
    if (input.dni === SIMULATED_UNAVAILABLE_DNI) return "UNAVAILABLE";
    return input.checkDigit === input.dni.slice(-1) ? "VERIFIED" : "MISMATCH";
  }

  async lookupPerson(dni: string): Promise<PersonLookup> {
    if (dni === SIMULATED_UNAVAILABLE_DNI) return { status: "UNAVAILABLE" };
    return { status: "FOUND", fullName: `PERSONA SIMULADA ${dni.slice(-4)}` };
  }
}

@Injectable()
export class DisabledIdentityProvider implements IdentityVerificationProvider {
  readonly name = "disabled" as const;
  readonly simulated = false;
  readonly assurance = "dni-validated" as const;

  async verify(): Promise<IdentityCheckResult> {
    throw new ServiceUnavailableException("La verificación de identidad todavía no está disponible.");
  }
}

export type ApisPeruOptions = {
  token: string;
  baseUrl: string;
  // 0 significa sin límite (plan premium).
  monthlyQuota: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

const APISPERU_DEFAULT_TIMEOUT_MS = 5_000;

type ApisPeruRecord = {
  dni?: unknown;
  nombres?: unknown;
  apellidoPaterno?: unknown;
  apellidoMaterno?: unknown;
  codVerifica?: unknown;
  codVerificaLetra?: unknown;
};
type ApisPeruOutcome = { kind: "FOUND"; record: ApisPeruRecord } | { kind: "NOT_FOUND" } | { kind: "UNAVAILABLE" };

function normalizeDni(value: unknown) {
  return String(value ?? "").trim().padStart(8, "0");
}

function text(value: unknown) {
  return String(value ?? "").trim();
}

/**
 * Consulta de DNI en apisperu.com (servicio de terceros, plan gratuito de 1000 consultas al mes).
 * Solo para DESARROLLO: no es una fuente oficial ni garantiza disponibilidad, y la configuración
 * impide usarlo con NODE_ENV=production. Compara el dígito verificador devuelto (`codVerifica` o `codVerificaLetra`)
 * con el escrito por la persona. No registra DNI, token, nombres ni la URL consultada.
 */
@Injectable()
export class ApisPeruIdentityProvider implements IdentityVerificationProvider {
  readonly name = "apisperu" as const;
  readonly simulated = false;
  readonly assurance = "dni-validated" as const;
  readonly monthlyQuota: number | undefined;
  private readonly logger = new Logger(ApisPeruIdentityProvider.name);

  constructor(private readonly options: ApisPeruOptions) {
    this.monthlyQuota = options.monthlyQuota > 0 ? options.monthlyQuota : undefined;
  }

  async verify(input: IdentityCheckInput): Promise<IdentityCheckResult> {
    const outcome = await this.query(input.dni);
    if (outcome.kind === "NOT_FOUND") return "MISMATCH";
    if (outcome.kind === "UNAVAILABLE") return "UNAVAILABLE";

    // El servicio devuelve el dígito verificador como número (codVerifica) y como letra (codVerificaLetra):
    // se acepta cualquiera de los dos, según lo que figure impreso en el documento de la persona.
    const accepted = [outcome.record.codVerifica, outcome.record.codVerificaLetra].map((value) => text(value).toUpperCase()).filter((value) => value !== "");
    // Una respuesta sin dígito verificador nunca cuenta como "no coincide": se trata como caída.
    if (accepted.length === 0) {
      this.logger.warn("apisperu devolvió una respuesta con una forma inesperada.");
      return "UNAVAILABLE";
    }
    return accepted.includes(input.checkDigit.trim().toUpperCase()) ? "VERIFIED" : "MISMATCH";
  }

  async lookupPerson(dni: string): Promise<PersonLookup> {
    const outcome = await this.query(dni);
    if (outcome.kind === "NOT_FOUND") return { status: "NOT_FOUND" };
    if (outcome.kind === "UNAVAILABLE") return { status: "UNAVAILABLE" };

    const { nombres, apellidoPaterno, apellidoMaterno } = outcome.record;
    const fullName = [nombres, apellidoPaterno, apellidoMaterno].map(text).filter((part) => part !== "").join(" ");
    if (fullName === "") {
      this.logger.warn("apisperu devolvió una respuesta con una forma inesperada.");
      return { status: "UNAVAILABLE" };
    }
    return { status: "FOUND", fullName };
  }

  // Única vía de acceso a la API: interpreta el estado HTTP y la forma de la respuesta.
  private async query(dni: string): Promise<ApisPeruOutcome> {
    const { token, baseUrl, timeoutMs = APISPERU_DEFAULT_TIMEOUT_MS, fetchImpl = fetch } = this.options;
    const url = `${baseUrl.replace(/\/$/, "")}/api/v1/dni/${encodeURIComponent(dni)}`;

    let response: Response;
    try {
      // El token viaja en la cabecera, no en la URL, para que no quede en registros de acceso.
      response = await fetchImpl(url, {
        method: "GET",
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      this.logger.warn("La consulta a apisperu falló o superó el tiempo de espera.");
      return { kind: "UNAVAILABLE" };
    }

    if (response.status === 404) return { kind: "NOT_FOUND" };
    if (!response.ok) {
      // 401/403: token inválido; 429: cuota agotada; 5xx: caída del proveedor.
      this.logger.warn(`apisperu respondió con HTTP ${response.status}.`);
      return { kind: "UNAVAILABLE" };
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      this.logger.warn("apisperu devolvió una respuesta que no es JSON.");
      return { kind: "UNAVAILABLE" };
    }

    const record = (typeof body === "object" && body !== null ? body : {}) as ApisPeruRecord & { success?: unknown; message?: unknown };
    // Un DNI inexistente responde HTTP 200 con {"success": false, "message": "No se encontraron resultados."}.
    // Cualquier otro success=false (límite, token, mantenimiento) no es un dato incorrecto: se trata como caída.
    if (record.success === false) {
      if (/no se encontr/i.test(text(record.message))) return { kind: "NOT_FOUND" };
      this.logger.warn("apisperu respondió success=false con un mensaje no reconocido.");
      return { kind: "UNAVAILABLE" };
    }
    if (normalizeDni(record.dni) !== dni) {
      this.logger.warn("apisperu devolvió una respuesta con una forma inesperada.");
      return { kind: "UNAVAILABLE" };
    }
    return { kind: "FOUND", record };
  }
}

/**
 * Espacio reservado para la integración oficial con RENIEC mediante la PIDE
 * (Plataforma de Interoperabilidad del Estado). Requiere convenio institucional,
 * credenciales de la entidad y la especificación del servicio que entregue RENIEC.
 * Al implementarla: devolver solo VERIFIED / MISMATCH / UNAVAILABLE y no persistir
 * nombres ni otros datos personales de la respuesta.
 */
@Injectable()
export class ReniecPideIdentityProvider implements IdentityVerificationProvider {
  readonly name = "reniec-pide" as const;
  readonly simulated = false;
  readonly assurance = "identity-verified" as const;

  async verify(): Promise<IdentityCheckResult> {
    throw new ServiceUnavailableException("La integración con RENIEC (PIDE) aún no está configurada.");
  }
}
