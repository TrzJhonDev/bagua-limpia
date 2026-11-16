export const WORKER_PASSWORD_MIN_LENGTH = 12;
export const WORKER_PASSWORD_MAX_LENGTH = 128;

// Fragmentos que vuelven una contraseña trivial de adivinar aunque tenga 12 caracteres.
const COMMON_FRAGMENTS = ["123456789012", "contraseña1234", "contrasena1234", "password1234", "qwertyuiop12", "bagualimpia", "municipalidad"];

/** Devuelve el motivo por el que una contraseña del personal no es aceptable, o null si lo es. */
export function workerPasswordProblem(password: string, dni: string): string | null {
  if (password.length < WORKER_PASSWORD_MIN_LENGTH || password.length > WORKER_PASSWORD_MAX_LENGTH) {
    return `La contraseña debe tener entre ${WORKER_PASSWORD_MIN_LENGTH} y ${WORKER_PASSWORD_MAX_LENGTH} caracteres.`;
  }
  if (/^(.)\1+$/u.test(password)) return "La contraseña no puede ser un mismo carácter repetido.";
  if (password.includes(dni)) return "La contraseña no puede contener tu DNI.";
  const lower = password.toLowerCase();
  if (COMMON_FRAGMENTS.some((fragment) => lower.includes(fragment))) return "Elige una contraseña menos común.";
  return null;
}
