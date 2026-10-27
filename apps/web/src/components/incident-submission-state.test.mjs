import assert from "node:assert/strict";
import test from "node:test";
import { beginIncidentSubmission, createIncidentSubmissionState, finishIncidentSubmission } from "./incident-submission-state.ts";

const payload = {
  categoryId: "c7afc370-3ea4-4909-b2f6-d0d52ab2f61a",
  description: "PRUEBA LOCAL E2E: comprobar el flujo de incidencias",
  location: { latitude: 0, longitude: 0 },
};

test("reutiliza la misma clave al reintentar exactamente el mismo contenido", () => {
  let sequence = 0;
  const createKey = () => `key-${++sequence}`;
  const first = beginIncidentSubmission(createIncidentSubmissionState(), payload, createKey);
  const failed = finishIncidentSubmission(first.state, false);
  const retry = beginIncidentSubmission(failed, payload, createKey);

  assert.equal(first.accepted, true);
  assert.equal(retry.accepted, true);
  assert.equal(retry.key, first.key);
  assert.equal(sequence, 1);
});

test("genera otra clave cuando cambia el contenido", () => {
  let sequence = 0;
  const createKey = () => `key-${++sequence}`;
  const first = beginIncidentSubmission(createIncidentSubmissionState(), payload, createKey);
  const failed = finishIncidentSubmission(first.state, false);
  const changed = beginIncidentSubmission(failed, { ...payload, description: `${payload.description} editada` }, createKey);

  assert.notEqual(changed.key, first.key);
  assert.equal(sequence, 2);
});

test("incluye la fotografía en la identidad del intento sin guardar sus bytes", () => {
  let sequence = 0;
  const createKey = () => `key-${++sequence}`;
  const withPhoto = {
    ...payload,
    photo: { name: "incidencia.jpg", size: 2048, type: "image/jpeg", lastModified: 1234 },
  };
  const first = beginIncidentSubmission(createIncidentSubmissionState(), withPhoto, createKey);
  const failed = finishIncidentSubmission(first.state, false);
  const retry = beginIncidentSubmission(failed, withPhoto, createKey);
  const changedPhoto = beginIncidentSubmission(
    finishIncidentSubmission(retry.state, false),
    { ...withPhoto, photo: { ...withPhoto.photo, size: 4096 } },
    createKey,
  );

  assert.equal(retry.key, first.key);
  assert.notEqual(changedPhoto.key, first.key);
});

test("rechaza un segundo envío mientras el primero sigue activo", () => {
  const first = beginIncidentSubmission(createIncidentSubmissionState(), payload, () => "key-1");
  const concurrent = beginIncidentSubmission(first.state, payload, () => "key-2");

  assert.equal(concurrent.accepted, false);
  assert.equal(concurrent.state, first.state);
});

test("limpia la clave después de una respuesta confirmada", () => {
  const first = beginIncidentSubmission(createIncidentSubmissionState(), payload, () => "key-1");
  const completed = finishIncidentSubmission(first.state, true);
  const next = beginIncidentSubmission(completed, payload, () => "key-2");

  assert.equal(next.key, "key-2");
});
