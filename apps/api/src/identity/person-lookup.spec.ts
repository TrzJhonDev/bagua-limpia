import { Logger } from "@nestjs/common";
import type { AuthCryptoService } from "../auth/auth-crypto.service";
import type { PrismaService } from "../prisma/prisma.service";
import { ApisPeruIdentityProvider, SimulatedIdentityProvider, type IdentityVerificationProvider } from "./identity-provider";
import { IdentityVerificationService } from "./identity-verification.service";

const TOKEN = "token-de-prueba-que-no-debe-aparecer-en-ningun-registro";
const DNI = "12345678";

function apisPeru(reply: Response | Error) {
  const fetchImpl = (async () => {
    if (reply instanceof Error) throw reply;
    return reply;
  }) as unknown as typeof fetch;
  return new ApisPeruIdentityProvider({ token: TOKEN, baseUrl: "https://dniruc.apisperu.com", monthlyQuota: 1000, fetchImpl });
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const person = (overrides: Record<string, unknown> = {}) => ({
  success: true,
  dni: DNI,
  nombres: "JUAN CARLOS",
  apellidoPaterno: "PEREZ",
  apellidoMaterno: "GARCIA",
  codVerifica: 8,
  codVerificaLetra: "H",
  ...overrides,
});

describe("Consulta del nombre asociado a un DNI (apisperu)", () => {
  const warnings: string[] = [];

  beforeAll(() => {
    Logger.overrideLogger({
      log: () => undefined,
      error: () => undefined,
      debug: () => undefined,
      verbose: () => undefined,
      warn: (message: unknown) => { warnings.push(String(message)); },
    });
  });
  afterAll(() => Logger.overrideLogger(["error", "warn"]));
  beforeEach(() => { warnings.length = 0; });

  it("devuelve el nombre completo: nombres y los dos apellidos", async () => {
    await expect(apisPeru(json(person())).lookupPerson(DNI)).resolves.toEqual({ status: "FOUND", fullName: "JUAN CARLOS PEREZ GARCIA" });
  });

  it("omite las partes vacías del nombre", async () => {
    const reply = json(person({ apellidoMaterno: "  ", nombres: "ANA" }));
    await expect(apisPeru(reply).lookupPerson(DNI)).resolves.toEqual({ status: "FOUND", fullName: "ANA PEREZ" });
  });

  it("un DNI inexistente (404 o success=false «No se encontraron resultados.») no se encuentra", async () => {
    await expect(apisPeru(json({ message: "no" }, 404)).lookupPerson(DNI)).resolves.toEqual({ status: "NOT_FOUND" });
    await expect(apisPeru(json({ success: false, message: "No se encontraron resultados." })).lookupPerson(DNI)).resolves.toEqual({ status: "NOT_FOUND" });
  });

  it("los errores del servicio y las respuestas raras no se toman por «no encontrado»", async () => {
    const replies = [
      json({}, 500),
      json({}, 429),
      json({ success: false, message: "Límite excedido" }),
      json(person({ dni: "87654321" })),
      json(person({ nombres: "", apellidoPaterno: "", apellidoMaterno: "" })),
      new Response("<html></html>", { status: 200 }),
      new Error("fallo de red"),
    ];
    for (const reply of replies) {
      await expect(apisPeru(reply).lookupPerson(DNI)).resolves.toEqual({ status: "UNAVAILABLE" });
    }
  });

  it("no registra el DNI, el token ni los nombres", async () => {
    await apisPeru(json(person({ dni: "87654321" }))).lookupPerson(DNI);
    await apisPeru(json(person({ nombres: "", apellidoPaterno: "", apellidoMaterno: "" }))).lookupPerson(DNI);
    await apisPeru(new Error(`fallo con ${TOKEN}`)).lookupPerson(DNI);

    expect(warnings.length).toBeGreaterThanOrEqual(3);
    const logged = warnings.join(" ");
    for (const secret of [DNI, TOKEN, "JUAN", "PEREZ"]) expect(logged).not.toContain(secret);
  });

  it("la verificación del dígito sigue funcionando con el mismo acceso a la API", async () => {
    await expect(apisPeru(json(person())).verify({ dni: DNI, checkDigit: "8" })).resolves.toBe("VERIFIED");
    await expect(apisPeru(json(person())).verify({ dni: DNI, checkDigit: "h" })).resolves.toBe("VERIFIED");
    await expect(apisPeru(json(person())).verify({ dni: DNI, checkDigit: "3" })).resolves.toBe("MISMATCH");
  });
});

describe("IdentityVerificationService.lookupPerson", () => {
  function service(provider: IdentityVerificationProvider, used = 0) {
    const events: unknown[] = [];
    const db = {
      auditEvent: {
        count: async () => used,
        create: async (args: unknown) => { events.push(args); return {}; },
      },
    };
    return {
      events,
      instance: new IdentityVerificationService({ enabled: true, db } as unknown as PrismaService, {} as AuthCryptoService, provider),
    };
  }

  it("el simulador devuelve un nombre de prueba y simula una caída con 99999999", async () => {
    const { instance } = service(new SimulatedIdentityProvider());
    await expect(instance.lookupPerson(DNI)).resolves.toEqual({ status: "FOUND", fullName: "PERSONA SIMULADA 5678" });
    await expect(instance.lookupPerson("99999999")).resolves.toEqual({ status: "UNAVAILABLE" });
  });

  it("un proveedor que no devuelve nombres responde «no disponible» sin gastar cuota", async () => {
    const withoutNames = { name: "reniec-pide", simulated: false, assurance: "identity-verified", monthlyQuota: 5, verify: async () => "VERIFIED" } as unknown as IdentityVerificationProvider;
    const { instance, events } = service(withoutNames);

    await expect(instance.lookupPerson(DNI)).resolves.toEqual({ status: "UNAVAILABLE" });
    expect(events).toHaveLength(0);
  });

  it("cada consulta se cuenta contra la cuota y se detiene al agotarse", async () => {
    const provider = apisPeru(json(person()));
    const first = service(provider, 0);
    await expect(first.instance.lookupPerson(DNI)).resolves.toMatchObject({ status: "FOUND" });
    expect(first.events).toHaveLength(1);

    const exhausted = service(provider, 1000);
    await expect(exhausted.instance.lookupPerson(DNI)).rejects.toThrow(/cuota mensual/);
    expect(exhausted.events).toHaveLength(0);
  });
});
