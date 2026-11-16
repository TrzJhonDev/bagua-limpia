import assert from "node:assert/strict";
import test from "node:test";
import { activationError, formatCodeInput, normalizeCodeInput, staffActions } from "./staff-activation-state.ts";

const complete = {
  dni: "12345678",
  code: "ABCDE-FGHJK",
  password: "Rio-Utcubamba-2026!",
  passwordConfirm: "Rio-Utcubamba-2026!",
  requiredKeys: ["staff-terms"],
  acceptedKeys: ["staff-terms"],
};

test("normaliza y da formato al código mientras se escribe o se pega", () => {
  assert.equal(normalizeCodeInput(" abcde-fghjk "), "ABCDEFGHJK");
  assert.equal(formatCodeInput("abcdefghjk"), "ABCDE-FGHJK");
  assert.equal(formatCodeInput("abc"), "ABC");
  assert.equal(formatCodeInput("abcdefghjkxyz"), "ABCDE-FGHJK");
  assert.equal(formatCodeInput(""), "");
});

test("una activación completa no tiene errores", () => {
  assert.equal(activationError(complete), null);
  assert.equal(activationError({ ...complete, code: "abcdefghjk" }), null);
});

test("señala el primer problema de la activación", () => {
  assert.match(activationError({ ...complete, dni: "1234" }), /DNI/);
  assert.match(activationError({ ...complete, code: "ABCDE" }), /10 caracteres/);
  assert.match(activationError({ ...complete, password: "corta", passwordConfirm: "corta" }), /entre 12 y 128/);
  assert.match(activationError({ ...complete, password: "Clave12345678xyz", passwordConfirm: "Clave12345678xyz" }), /DNI/);
  assert.match(activationError({ ...complete, passwordConfirm: "otra-contraseña-larga" }), /no coinciden/);
  assert.match(activationError({ ...complete, acceptedKeys: [] }), /compromisos/);
});

test("ofrece solo las acciones que tienen sentido para cada estado", () => {
  assert.deepEqual(staffActions("active", false), { canChangeRole: true, canDeactivate: true, canReactivate: false, canIssueCode: true });
  assert.deepEqual(staffActions("invited", false), { canChangeRole: false, canDeactivate: true, canReactivate: false, canIssueCode: true });
  assert.deepEqual(staffActions("invitation-expired", false), { canChangeRole: false, canDeactivate: false, canReactivate: false, canIssueCode: true });
  assert.deepEqual(staffActions("deactivated", false), { canChangeRole: false, canDeactivate: false, canReactivate: true, canIssueCode: false });
  assert.deepEqual(staffActions("active", true), { canChangeRole: false, canDeactivate: false, canReactivate: false, canIssueCode: false });
});
