# Base de datos de Bagua Limpia

## Fuente de verdad

La persistencia activa utiliza MySQL 8 con Prisma ORM 7:

- `apps/api/prisma/schema.prisma`: modelo activo;
- `apps/api/prisma.config.ts`: configuración de Prisma CLI;
- `apps/api/prisma/migrations-mysql/`: único historial ejecutable por la configuración actual;
- `apps/api/src/prisma/prisma.service.ts`: conexión de la API mediante `@prisma/adapter-mariadb`.

`apps/api/prisma/migrations/` conserva el historial anterior de PostgreSQL como referencia. Su `migration_lock.toml` declara ese proveedor, pero Prisma CLI no utiliza ese directorio. No deben mezclarse migraciones de ambos motores.

## Configuración local

```env
DATABASE_ENABLED=false
DATABASE_URL=mysql://bagua_limpia_dev:change_me@localhost:3306/bagua_limpia_dev
DIRECT_URL=mysql://bagua_limpia_dev:change_me@localhost:3306/bagua_limpia_dev
INCIDENT_CREATION_ENABLED=false
INCIDENT_CREATION_MODE=disabled
INCIDENT_LOCAL_SANDBOX_CITIZEN_IDS=
INCIDENT_IDEMPOTENCY_TTL_HOURS=24
```

- `DATABASE_ENABLED` controla si la API abre la conexión.
- `DATABASE_URL` es utilizada por la API.
- `DIRECT_URL` es utilizada por Prisma CLI.
- `INCIDENT_CREATION_ENABLED` es un interruptor heredado; establecerlo en `true` no habilita publicaciones.
- `INCIDENT_CREATION_MODE=local-sandbox` solo permite escrituras con `NODE_ENV=development`, una cuenta sintética incluida por UUID interno en `INCIDENT_LOCAL_SANDBOX_CITIZEN_IDS` y la conexión efectiva `localhost` o `127.0.0.1:3306/bagua_limpia_dev`. Fuera de esas condiciones la API responde `503`.
- El modo local guarda incidencias sintéticas de prueba; no verifica identidad ni representa un envío real al municipio.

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

La migración MySQL inicial incorpora tablas operativas, analíticas y de auditoría, además de:

- roles y categorías iniciales;
- coordenadas validadas como latitud y longitud;
- límites de sectores como GeoJSON;
- una sola asignación activa por incidencia;
- sesiones con exactamente un titular;
- configuración predictiva desactivada.

Reglas permanentes:

- los DNI se almacenan protegidos, nunca como texto visible;
- las fotografías permanecen fuera de MySQL y `evidence` conserva sus metadatos;
- los sectores reales requieren una fuente municipal validada;
- los datos de demostración deben marcarse como sintéticos;
- la creación de incidencias responde `503` hasta disponer de verificación de identidad autorizada y persistida.

## Salud y operación

`GET /api/health` informa:

- `disabled`: conexión desactivada;
- `available`: MySQL disponible;
- `unavailable`: conexión habilitada pero no disponible, con HTTP `503`.

Los procedimientos automatizados de respaldo y restauración todavía no están implementados. Antes de producción deben probarse sobre una base temporal aislada.
