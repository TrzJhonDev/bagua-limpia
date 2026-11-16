import { Logger } from "@nestjs/common";
import { ApisPeruIdentityProvider } from "./identity-provider";

const TOKEN = "token-de-prueba-que-no-debe-aparecer-en-ningun-registro";
const DNI = "12345678";

type FetchCall = { url: string; init: RequestInit | undefined };

function providerResponding(reply: Response | Error, quota = 1000) {
  const calls: FetchCall[] = [];
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    if (reply instanceof Error) throw reply;
    return reply;
  }) as typeof fetch;
  const provider = new ApisPeruIdentityProvider({ token: TOKEN, baseUrl: "https://dniruc.apisperu.com/", monthlyQuota: quota, fetchImpl });
  return { provider, calls };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const person = (overrides: Record<string, unknown> = {}) => ({
  dni: DNI,
  nombres: "NOMBRE DE PRUEBA",
  apellidoPaterno: "APELLIDO",
  apellidoMaterno: "PRUEBA",
  codVerifica: "8",
  ...overrides,
});

describe("ApisPeruIdentityProvider", () => {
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

  it("consulta GET /api/v1/dni/{dni} con el token en la cabecera y nunca en la URL", async () => {
    const { provider, calls } = providerResponding(json(person()));

    await provider.verify({ dni: DNI, checkDigit: "8" });

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(`https://dniruc.apisperu.com/api/v1/dni/${DNI}`);
    expect(calls[0]?.url).not.toContain(TOKEN);
    expect(calls[0]?.init?.method).toBe("GET");
    expect(calls[0]?.init?.headers).toEqual(expect.objectContaining({ Authorization: `Bearer ${TOKEN}` }));
  });

  it("verifica cuando el dígito coincide, sin distinguir mayúsculas ni tipo de dato", async () => {
    await expect(providerResponding(json(person())).provider.verify({ dni: DNI, checkDigit: "8" })).resolves.toBe("VERIFIED");
    await expect(providerResponding(json(person({ codVerifica: 8 }))).provider.verify({ dni: DNI, checkDigit: "8" })).resolves.toBe("VERIFIED");
    await expect(providerResponding(json(person({ codVerifica: "k" }))).provider.verify({ dni: DNI, checkDigit: "K" })).resolves.toBe("VERIFIED");
  });

  it("acepta como dígito verificador el número o la letra, y rechaza cualquier otro", async () => {
    const reply = () => json(person({ codVerifica: 5, codVerificaLetra: "e" }));
    await expect(providerResponding(reply()).provider.verify({ dni: DNI, checkDigit: "5" })).resolves.toBe("VERIFIED");
    await expect(providerResponding(reply()).provider.verify({ dni: DNI, checkDigit: "E" })).resolves.toBe("VERIFIED");
    await expect(providerResponding(reply()).provider.verify({ dni: DNI, checkDigit: "7" })).resolves.toBe("MISMATCH");
    await expect(providerResponding(reply()).provider.verify({ dni: DNI, checkDigit: "K" })).resolves.toBe("MISMATCH");
  });

  it("un DNI inexistente (HTTP 200 con success=false y «No se encontraron resultados.») no coincide", async () => {
    const notFound = () => json({ success: false, message: "No se encontraron resultados." });
    await expect(providerResponding(notFound()).provider.verify({ dni: "00000000", checkDigit: "0" })).resolves.toBe("MISMATCH");
    await expect(providerResponding(json({ success: false, message: "NO SE ENCONTRÓ el registro" })).provider.verify({ dni: DNI, checkDigit: "8" })).resolves.toBe("MISMATCH");
  });

  it("cualquier otro success=false se trata como servicio no disponible, no como dato incorrecto", async () => {
    for (const message of ["Límite de consultas excedido", "Token inválido", "Servicio en mantenimiento", undefined]) {
      await expect(providerResponding(json({ success: false, message })).provider.verify({ dni: DNI, checkDigit: "8" })).resolves.toBe("UNAVAILABLE");
    }
  });

  it("acepta una respuesta que solo trae la letra", async () => {
    const { provider } = providerResponding(json(person({ codVerifica: undefined, codVerificaLetra: "K" })));
    await expect(provider.verify({ dni: DNI, checkDigit: "K" })).resolves.toBe("VERIFIED");
  });

  it("no coincide cuando el dígito es distinto o el DNI no existe (404)", async () => {
    await expect(providerResponding(json(person())).provider.verify({ dni: DNI, checkDigit: "3" })).resolves.toBe("MISMATCH");
    await expect(providerResponding(json({ message: "No encontrado" }, 404)).provider.verify({ dni: DNI, checkDigit: "8" })).resolves.toBe("MISMATCH");
  });

  it("acepta un DNI devuelto como número sin el cero inicial", async () => {
    const { provider } = providerResponding(json(person({ dni: 1234567, codVerifica: "5" })));
    await expect(provider.verify({ dni: "01234567", checkDigit: "5" })).resolves.toBe("VERIFIED");
  });

  it("trata como no disponible los errores del servicio, sin contarlos como datos incorrectos", async () => {
    for (const status of [401, 403, 429, 500, 503]) {
      await expect(providerResponding(json({ message: "error" }, status)).provider.verify({ dni: DNI, checkDigit: "8" })).resolves.toBe("UNAVAILABLE");
    }
    await expect(providerResponding(new Error("fallo de red")).provider.verify({ dni: DNI, checkDigit: "8" })).resolves.toBe("UNAVAILABLE");
    await expect(providerResponding(new DOMException("tiempo agotado", "TimeoutError")).provider.verify({ dni: DNI, checkDigit: "8" })).resolves.toBe("UNAVAILABLE");
  });

  it("trata como no disponible una respuesta con forma inesperada", async () => {
    const unexpected = [
      json(person({ codVerifica: undefined })),
      json(person({ codVerifica: "" })),
      json(person({ dni: "87654321" })),
      json({ success: false, message: "Límite excedido" }),
      json([]),
      new Response("<html>mantenimiento</html>", { status: 200 }),
    ];
    for (const reply of unexpected) {
      await expect(providerResponding(reply).provider.verify({ dni: DNI, checkDigit: "8" })).resolves.toBe("UNAVAILABLE");
    }
  });

  it("no registra el DNI, el token ni los datos de la persona", async () => {
    await providerResponding(json({ message: "error" }, 500)).provider.verify({ dni: DNI, checkDigit: "8" });
    await providerResponding(new Error(`fallo con ${TOKEN} y ${DNI}`)).provider.verify({ dni: DNI, checkDigit: "8" });
    await providerResponding(json(person({ dni: "87654321" }))).provider.verify({ dni: DNI, checkDigit: "8" });

    expect(warnings.length).toBeGreaterThanOrEqual(3);
    const logged = warnings.join(" ");
    expect(logged).not.toContain(DNI);
    expect(logged).not.toContain(TOKEN);
    expect(logged).not.toContain("NOMBRE DE PRUEBA");
  });

  it("expone la cuota mensual solo cuando el plan tiene límite", () => {
    expect(providerResponding(json(person()), 1000).provider.monthlyQuota).toBe(1000);
    expect(providerResponding(json(person()), 0).provider.monthlyQuota).toBeUndefined();
    expect(providerResponding(json(person())).provider.assurance).toBe("dni-validated");
  });
});
