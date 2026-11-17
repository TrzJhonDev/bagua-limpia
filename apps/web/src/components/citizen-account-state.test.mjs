import assert from "node:assert/strict";
import test from "node:test";
import { loginError, normalizeResetCode, pinFormatError, pinResetError, registrationError, staffPinResetError, toAcceptedDocuments, toggleKey } from "./citizen-account-state.ts";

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

test("valida el restablecimiento del PIN con el código de ventanilla", () => {
  const draft = { dni: "12345678", code: "abcde-fghjk", pin: "408517", pinConfirm: "408517" };
  assert.equal(pinResetError(draft), null);
  assert.equal(pinResetError({ ...draft, code: " ABCDEFGHJK " }), null);
  assert.match(pinResetError({ ...draft, dni: "1234" }), /DNI válido/);
  assert.match(pinResetError({ ...draft, code: "ABC" }), /código de 10/);
  assert.match(pinResetError({ ...draft, code: "ABCDEFGHI0" }), /código de 10/);
  assert.match(pinResetError({ ...draft, pin: "4085", pinConfirm: "4085" }), /6 números/);
  assert.match(pinResetError({ ...draft, pinConfirm: "408518" }), /no coinciden/);
  assert.equal(normalizeResetCode("abcde fghjk"), "ABCDEFGHJK");
});

test("el personal debe confirmar que verificó el DNI antes de generar el código", () => {
  assert.equal(staffPinResetError("12345678", true), null);
  assert.match(staffPinResetError("1234", true), /DNI válido/);
  assert.match(staffPinResetError("12345678", false), /verificaste el DNI/);
});
