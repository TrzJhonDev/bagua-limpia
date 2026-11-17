# Base de datos de Bagua Limpia

## Fuente de verdad

La persistencia activa utiliza **PostgreSQL en Neon** con Prisma ORM 7:

- `apps/api/prisma/schema.prisma`: modelo activo;
- `apps/api/prisma.config.ts`: configuración de Prisma CLI (usa `DIRECT_URL`, la dirección sin pooler);
- `apps/api/prisma/migrations-postgresql/`: único historial ejecutable por la configuración actual (migración base `20261116020000_postgresql_baseline`: DDL generado por Prisma más las restricciones, el índice parcial y los datos de referencia que Prisma no puede expresar);
- `apps/api/src/prisma/database-adapter.ts`: único lugar donde se elige el adaptador (`@prisma/adapter-neon`); lo usan `prisma.service.ts` y todos los scripts.

Dos historiales anteriores se conservan solo como referencia y Prisma CLI no los utiliza: `apps/api/prisma/migrations-mysql/` (MySQL, hasta noviembre de 2026) y `apps/api/prisma/migrations/` (PostgreSQL original, anterior a los cambios de esquema actuales). No deben mezclarse con el activo ni se les agregan migraciones.

### Tipos y diferencias respecto de MySQL

- Las fechas son `timestamptz(6)`: guardan instantes absolutos y no dependen de la zona horaria de la sesión.
- Los identificadores siguen siendo `CHAR(36)` (UUID) y las huellas `CHAR(64)`.
- Los enumerados son tipos nativos de PostgreSQL.
- «Una sola asignación activa por incidencia» es un índice único **parcial** (`WHERE active`).
- PostgreSQL distingue mayúsculas y minúsculas: la búsqueda por código público usa `mode: "insensitive"`, pero la unicidad del nombre de una categoría ya no ignora mayúsculas (MySQL sí lo hacía).

## Configuración (Neon)

Crea un proyecto en Neon (región AWS São Paulo, `aws-sa-east-1`; no se puede cambiar después) y, dentro de él, una base llamada exactamente `bagua_limpia_dev`. En el botón «Connect» de Neon copia las dos direcciones.

```env
DATABASE_ENABLED=false
DATABASE_URL=postgresql://bagua_limpia_dev:change_me@ep-xxxx-pooler.sa-east-1.aws.neon.tech/bagua_limpia_dev?sslmode=require&channel_binding=require
DIRECT_URL=postgresql://bagua_limpia_dev:change_me@ep-xxxx.sa-east-1.aws.neon.tech/bagua_limpia_dev?sslmode=require&channel_binding=require
DEVELOPMENT_DATABASE_ALLOW_REMOTE=true
INCIDENT_CREATION_ENABLED=false
INCIDENT_CREATION_MODE=disabled
INCIDENT_LOCAL_SANDBOX_CITIZEN_IDS=
INCIDENT_IDEMPOTENCY_TTL_HOURS=24
```

- `DATABASE_ENABLED` controla si la API abre la conexión.
- `DATABASE_URL` es utilizada por la API: dirección **con pooler** (el host contiene `-pooler`).
- `DIRECT_URL` es utilizada por Prisma CLI para las migraciones: dirección **sin pooler**.
- `DEVELOPMENT_DATABASE_ALLOW_REMOTE=true` autoriza usar un servidor remoto (Neon) como base de **desarrollo**. Sin esto, los datos de prueba y los comandos de limpieza solo funcionan con una base local. No se admite con `NODE_ENV=production`.
- `INCIDENT_CREATION_ENABLED` es un interruptor heredado; establecerlo en `true` no habilita publicaciones.
- `INCIDENT_CREATION_MODE=local-sandbox` solo permite escrituras con `NODE_ENV=development`, una cuenta sintética incluida por UUID interno en `INCIDENT_LOCAL_SANDBOX_CITIZEN_IDS` y una base de desarrollo verificada (ver «Protección de la base de desarrollo»). Fuera de esas condiciones la API responde `503`.
- `citizen_pin_resets` guarda los códigos de restablecimiento del PIN ciudadano (solo su huella HMAC, vencimiento, uso, anulación y quién los emitió).
- `worker_invitations` guarda los códigos de activación del personal solo como huella (`code_hash`, HMAC) con su vencimiento, uso y anulación; las cuentas invitadas nacen `active = false` con una contraseña aleatoria que nadie conoce.
- Los ciudadanos tienen `pin_hash` (PIN protegido con HMAC y Argon2id) y `pin_set_at`. `legal_acceptances` guarda qué versión y qué huella SHA-256 de cada documento legal aceptó un ciudadano (o, más adelante, un trabajador): exactamente un titular (restricción CHECK) y claves foráneas en RESTRICT para que la evidencia no se borre en cascada.
- `INCIDENT_CREATION_MODE=verified-citizens` solo permite registrar a ciudadanos con identidad verificada y con los documentos legales vigentes aceptados; si la verificación fue simulada, solo en desarrollo con la base local y como datos sintéticos.
- El modo local guarda incidencias sintéticas de prueba; no verifica identidad ni representa un envío real al municipio.

### Protección de la base de desarrollo

Los datos sintéticos, las cuentas de prueba y las limpiezas solo pueden tocar una base que sea inequívocamente de desarrollo (`apps/api/src/config/development-database.ts`). Se exigen **las tres** condiciones:

1. `NODE_ENV=development`.
2. La base se llama exactamente `bagua_limpia_dev`. La de producción debe llamarse distinto (por ejemplo `bagua_limpia`).
3. Si el servidor no es local, `DEVELOPMENT_DATABASE_ALLOW_REMOTE=true`.

La API además comprueba con `SELECT current_database()` que la conexión real apunta a esa base, no solo la dirección escrita.

Las contraseñas con caracteres especiales deben codificarse como URL. El repositorio solo contiene valores de ejemplo; las credenciales reales permanecen en el `.env` local ignorado por Git.

## Comandos

Todos se ejecutan desde la raíz:

```powershell
# Generar el cliente sin modificar la base
pnpm db:generate

# Consultar migraciones pendientes
pnpm db:migrate:status

# Aplicar migraciones versionadas
pnpm db:migrate:deploy

# Crear una migración durante desarrollo controlado
pnpm db:migrate:dev
```

`db:migrate:dev` no debe ejecutarse contra bases compartidas o productivas. Una migración aplicada no se modifica; cualquier cambio posterior se registra en una migración nueva.

## Modelo y reglas

La migración base de PostgreSQL incorpora tablas operativas, analíticas y de auditoría, además de:

- roles y categorías iniciales;
- coordenadas validadas como latitud y longitud;
- límites de sectores como GeoJSON;
- una sola asignación activa por incidencia;
- sesiones con exactamente un titular;
- configuración predictiva desactivada.

Reglas permanentes:

- los DNI se almacenan protegidos, nunca como texto visible;
- las fotografías permanecen fuera de la base de datos y `evidence` conserva sus metadatos;
- los sectores reales requieren una fuente municipal validada;
- los datos de demostración deben marcarse como sintéticos;
- la creación de incidencias por ciudadanos responde `503` hasta disponer de verificación de identidad autorizada y persistida;
- el registro por el personal guarda el canal en `incidents.source` (`STAFF_PHONE`, `STAFF_FIELD`, `STAFF_COUNTER`; los reportes ciudadanos usan `CITIZEN`) y el autor en `reported_by_worker_id`. Fuera de producción se marca como sintético.

## Salud y operación

`GET /api/health` informa:

- `disabled`: conexión desactivada;
- `available`: PostgreSQL disponible;
- `unavailable`: conexión habilitada pero no disponible, con HTTP `503`.

Los procedimientos automatizados de respaldo y restauración todavía no están implementados. Antes de producción deben probarse sobre una base temporal aislada.

**Neon, plan gratuito:** 1 GB por proyecto, 100 horas de cómputo al mes, el cómputo se suspende tras 5 minutos sin uso (la primera consulta tarda en despertarlo), sin garantía de disponibilidad, sin respaldos programados y con 6 horas de historial. Es adecuado para desarrollo; **no** para la base de la municipalidad en producción. Revisar con la asesoría legal la transferencia de datos personales fuera del país (los servidores de São Paulo están en Brasil).
