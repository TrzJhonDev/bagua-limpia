export type IncidentSubmissionPayload = {
  categoryId: string;
  description: string;
  addressReference?: string;
  location: { latitude: number; longitude: number };
  photo?: { name: string; size: number; type: string; lastModified: number };
};

type PendingSubmission = {
  fingerprint: string;
  key: string;
};

export type IncidentSubmissionState = {
  active: boolean;
  pending: PendingSubmission | null;
};

export type IncidentSubmissionAttempt = {
  accepted: boolean;
  key?: string;
  state: IncidentSubmissionState;
};

export function createIncidentSubmissionState(): IncidentSubmissionState {
  return { active: false, pending: null };
}

function fingerprintPayload(payload: IncidentSubmissionPayload) {
  return JSON.stringify({
    categoryId: payload.categoryId,
    description: payload.description,
    addressReference: payload.addressReference ?? null,
    latitude: payload.location.latitude,
    longitude: payload.location.longitude,
    photo: payload.photo ?? null,
  });
}

export function beginIncidentSubmission(
  state: IncidentSubmissionState,
  payload: IncidentSubmissionPayload,
  createKey: () => string,
): IncidentSubmissionAttempt {
  if (state.active) return { accepted: false, state };

  const fingerprint = fingerprintPayload(payload);
  const pending = state.pending?.fingerprint === fingerprint ? state.pending : { fingerprint, key: createKey() };

  return {
    accepted: true,
    key: pending.key,
    state: { active: true, pending },
  };
}

export function finishIncidentSubmission(state: IncidentSubmissionState, confirmed: boolean): IncidentSubmissionState {
  return { active: false, pending: confirmed ? null : state.pending };
}
