import { pinProblem } from "./pin-policy";

const DNI = "73829164";

describe("pinProblem", () => {
  it("acepta un PIN de 6 números que no es obvio", () => {
    expect(pinProblem("408517", DNI)).toBeNull();
    expect(pinProblem("930271", DNI)).toBeNull();
  });

  it("exige exactamente 6 números", () => {
    for (const pin of ["", "12345", "1234567", "12345a", "abcdef", "40 851", "408 517"]) {
      expect(pinProblem(pin, DNI)).toMatch(/exactamente 6 números/);
    }
  });

  it("rechaza números repetidos y consecutivos, ascendentes o descendentes", () => {
    for (const pin of ["000000", "111111", "999999", "123456", "234567", "345678", "456789", "654321", "987654", "876543"]) {
      expect(pinProblem(pin, DNI)).toMatch(/menos obvio/);
    }
  });

  it("rechaza bloques repetidos y los PIN más comunes", () => {
    for (const pin of ["121212", "123123", "454545", "482482", "159753", "147258", "696969"]) {
      expect(pinProblem(pin, DNI)).toMatch(/menos obvio/);
    }
  });

  it("rechaza un PIN que sea una parte del DNI", () => {
    expect(pinProblem("738291", DNI)).toMatch(/parte de tu DNI/);
    expect(pinProblem("829164", DNI)).toMatch(/parte de tu DNI/);
    expect(pinProblem("382916", DNI)).toMatch(/parte de tu DNI/);
    // Una secuencia que no está en el DNI sí se acepta.
    expect(pinProblem("738192", DNI)).toBeNull();
  });
});
