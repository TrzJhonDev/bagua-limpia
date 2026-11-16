import { PrismaNeon } from "@prisma/adapter-neon";

// Único lugar donde se elige el adaptador de base de datos (PostgreSQL en Neon). Todo el código y los scripts
// lo piden aquí, de modo que cambiar de proveedor es un cambio de una sola línea.
//
// Neon suspende el cómputo tras 5 minutos sin uso: la primera conexión puede tardar unos segundos en despertarlo,
// por eso el tiempo de espera de conexión es holgado.
export function createDatabaseAdapter(connectionString: string) {
  return new PrismaNeon({ connectionString, connectionTimeoutMillis: 20_000, max: 10 });
}
