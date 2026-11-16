import assert from "node:assert/strict";
import test from "node:test";
import { loginError, pinFormatError, registrationError, toAcceptedDocuments, toggleKey } from "./citizen-account-state.ts";

const complete = {
  dni: "12345678",
  checkDigit: "8",
  pin: "408517",
  pinConfirm: "408517",
  requiredKeys: ["citizen-terms", "citizen-privacy"],
  acceptedKeys: ["citizen-terms", "citizen-privacy"],
};

test("un registro completo no tiene errores", () => {
  assert.equal(registrationError(complete), null);
  assert.equal(registrationError({ ...complete, checkDigit: "k" }), null);
});

test("señala el primer problema del registro", () => {
  assert.match(registrationError({ ...complete, dni: "1234567" }), /DNI válido/);
  assert.match(registrationError({ ...complete, checkDigit: "" }), /dígito verificador/);
  assert.match(registrationError({ ...complete, checkDigit: "12" }), /dígito verificador/);
  assert.match(registrationError({ ...complete, pin: "12345", pinConfirm: "12345" }), /6 números/);
  assert.match(registrationError({ ...complete, pin: "12345a", pinConfirm: "12345a" }), /6 números/);
  assert.match(registrationError({ ...complete, pinConfirm: "408518" }), /no coinciden/);
  assert.match(registrationError({ ...complete, acceptedKeys: ["citizen-terms"] }), /términos de uso y el aviso de privacidad/);
  assert.match(registrationError({ ...complete, acceptedKeys: [] }), /términos de uso y el aviso de privacidad/);
});

test("valida el ingreso con DNI y PIN", () => {
  assert.equal(loginError("12345678", "408517"), null);
  assert.match(loginError("1234", "408517"), /DNI válido/);
  assert.match(loginError("12345678", "4085"), /6 números/);
  assert.equal(pinFormatError("000000"), null);
});

test("envía la versión de cada documento aceptado y solo de los aceptados", () => {
  const documents = [
    { key: "citizen-terms", version: "2026-11-16", title: "Términos", draft: true, sections: [], sha256: "a" },
    { key: "citizen-privacy", version: "2026-11-16", title: "Privacidad", draft: true, sections: [], sha256: "b" },
  ];
  assert.deepEqual(toAcceptedDocuments(documents, ["citizen-privacy"]), [{ key: "citizen-privacy", version: "2026-11-16" }]);
  assert.deepEqual(toAcceptedDocuments(documents, []), []);
});

test("alterna las casillas de aceptación", () => {
  assert.deepEqual(toggleKey([], "a"), ["a"]);
  assert.deepEqual(toggleKey(["a", "b"], "a"), ["b"]);
});
