import {
  ACTIVATION_CODE_LENGTH,
  formatActivationCode,
  generateActivationCode,
  isValidActivationCodeFormat,
  normalizeActivationCode,
} from "./activation-code";
import { workerPasswordProblem } from "./worker-password-policy";

describe("Código de activación", () => {
  it("tiene 10 caracteres sin símbolos que se confundan (0, O, 1, I, L)", () => {
    for (let index = 0; index < 200; index += 1) {
      const code = generateActivationCode();
      expect(code).toHaveLength(ACTIVATION_CODE_LENGTH);
      expect(code).toMatch(/^[A-HJKMNP-Z2-9]+$/);
      expect(isValidActivationCodeFormat(code)).toBe(true);
    }
  });

  it("no repite códigos en una muestra grande", () => {
    const codes = new Set(Array.from({ length: 2000 }, () => generateActivationCode()));
    expect(codes.size).toBe(2000);
  });

  it("se normaliza tal como lo escriba o dicte la persona", () => {
    expect(normalizeActivationCode("abcde-fghjk")).toBe("ABCDEFGHJK");
    expect(normalizeActivationCode(" abcde  fghjk ")).toBe("ABCDEFGHJK");
    expect(formatActivationCode("ABCDEFGHJK")).toBe("ABCDE-FGHJK");
    expect(normalizeActivationCode(formatActivationCode("ABCDEFGHJK"))).toBe("ABCDEFGHJK");
  });

  it("rechaza formatos que no pueden ser un código", () => {
    for (const value of ["", "ABC", "ABCDEFGHJ", "ABCDEFGHJKM", "ABCDEFGHI0", "abcdefghjk"]) {
      expect(isValidActivationCodeFormat(value)).toBe(false);
    }
  });
});

describe("workerPasswordProblem", () => {
  const dni = "12345678";

  it("acepta una contraseña razonable", () => {
    expect(workerPasswordProblem("Rio-Utcubamba-2026!", dni)).toBeNull();
    expect(workerPasswordProblem("una frase larga y rara", dni)).toBeNull();
  });

  it("exige entre 12 y 128 caracteres", () => {
    expect(workerPasswordProblem("corta", dni)).toMatch(/entre 12 y 128/);
    expect(workerPasswordProblem("a".repeat(11) + "b", dni)).toBeNull();
    expect(workerPasswordProblem("x1".repeat(65), dni)).toMatch(/entre 12 y 128/);
  });

  it("rechaza un solo carácter repetido, el DNI y fragmentos muy comunes", () => {
    expect(workerPasswordProblem("a".repeat(14), dni)).toMatch(/repetido/);
    expect(workerPasswordProblem("Clave" + dni + "xyz", dni)).toMatch(/DNI/);
    for (const password of ["123456789012", "MiContraseña1234", "Password1234!", "bagualimpia-2026", "Municipalidad-Bagua"]) {
      expect(workerPasswordProblem(password, "73829164")).toMatch(/menos común/);
    }
  });
});
