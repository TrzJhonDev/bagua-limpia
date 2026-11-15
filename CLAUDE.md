# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Proyecto

Bagua Limpia: plataforma municipal (Municipalidad Provincial de Bagua, Perú) donde la ciudadanía reporta incidencias de limpieza pública y el personal municipal las gestiona. Todos los textos visibles, la documentación, los mensajes de error y los scopes de commits están en **español**. Los textos nuevos de la interfaz y la documentación deben seguir en español.

Monorepositorio con pnpm y Turborepo. El workspace contiene solo `apps/*`. No existe `packages/` a propósito; no se deben crear paquetes compartidos sin una reutilización real.

- `apps/web`: Next.js (App Router) y React, puerto 3000. CSS global simple (`src/app/globals.css`), Leaflet para mapas e íconos de lucide-react. No usa Tailwind, Zod, React Query, Axios, etc. No se deben incorporar ni documentar bibliotecas que no estén instaladas (ver `TECNOLOGIAS.md`).
- `apps/api`: API REST con NestJS, puerto 3001, prefijo global `/api`. Prisma 7 y MySQL 8 mediante `@prisma/adapter-mariadb`.
- `services/prediction`: componente opcional en Python 3.12 (pandas/scikit-learn, pytest, ruff). Está desactivado por defecto y no forma parte de `pnpm dev`.
- `infrastructure/scripts/*.ps1`: scripts operativos para Windows (iniciar desarrollo, crear administrador, restablecer contraseña del personal, verificar requisitos).

## Comandos

Se ejecutan desde la raíz del repositorio (el entorno principal de desarrollo es Windows con PowerShell).

```powershell
Copy-Item .env.example .env; pnpm install --frozen-lockfile; pnpm auth:init-secret   # preparación inicial
pnpm dev            # web y api
pnpm dev:web / pnpm dev:api
pnpm typecheck      # en la api ejecuta `prisma generate` antes
pnpm test
pnpm build
pnpm format         # prettier --write .
```

Una sola prueba:

```powershell
# API (Jest + ts-jest en modo ESM; las pruebas son src/**/*.spec.ts)
pnpm --filter @bagua-limpia/api exec node --experimental-vm-modules node_modules/jest/bin/jest.js --runInBand src/incidents/location-policy.spec.ts
pnpm --filter @bagua-limpia/api exec node --experimental-vm-modules node_modules/jest/bin/jest.js --runInBand -t "nombre de la prueba"

# Web (node:test, solo módulos de estado con lógica pura; no hay pruebas de interfaz)
pnpm --filter @bagua-limpia/web exec node --test src/components/incident-submission-state.test.mjs

# Predicción
cd services/prediction; pytest
```

Base de datos (Prisma CLI usa `DIRECT_URL`; la API usa `DATABASE_URL` y solo se conecta si `DATABASE_ENABLED=true`):

```powershell
pnpm db:generate
pnpm db:migrate:status
pnpm db:migrate:deploy
pnpm db:migrate:dev   # crea una migración; nunca contra una base compartida o productiva
```

Cuentas del personal y administrador: `infrastructure/scripts/create-admin.ps1` y `reset-worker-password.ps1` (envuelven los scripts tsx `auth:create-admin` y `auth:reset-password` de la api).

## Arquitectura

**La web nunca accede a la base de datos.** La autenticación, la autorización, las reglas de negocio y la persistencia están en la API. La web llama a la API directamente con `fetch(`${NEXT_PUBLIC_API_URL}/...`, { credentials: "include" })` desde componentes de cliente. Los componentes de servidor protegen las rutas con `apps/web/src/lib/server-auth.ts` (`requireCitizen` / `requireWorker` / `requireAdministrator`), que reenvían las cookies a `GET /api/auth/session` y redirigen si falla.

Áreas de rutas: `/` (portada pública y acceso ciudadano con DNI), `/ciudadano/*` (portal ciudadano: reportes y detalle por código), `/admin/*` (personal: panel, incidencias, categorías, configuración; `/admin/login`).

**Advertencia sobre la versión de Next.js** (de `apps/web/AGENTS.md`): la versión instalada tiene cambios incompatibles respecto de lo que Claude conoce por su entrenamiento. Antes de escribir código de Next, lee la guía correspondiente en `apps/web/node_modules/next/dist/docs/`. `next dev` vuelve a agregar ese bloque a `AGENTS.md` (y modifica `next-env.d.ts`), así que esos cambios en el diff son ruido esperado.

**Módulos de la API** (`apps/api/src`): `auth`, `incidents`, `health`, `feature-flags`, `prisma`, `config`.
- Las variables de entorno se validan al arrancar en `config/environment.ts` (se cargan desde `../../.env` y luego `apps/api/.env`). Las variables nuevas se agregan ahí y en `.env.example`.
- El `ValidationPipe` global usa `whitelist` y `forbidNonWhitelisted`, así que todo campo de una solicitud debe declararse en un DTO con class-validator.
- La autenticación usa sesiones en el servidor. El navegador recibe un token aleatorio en una cookie HttpOnly y la base guarda solo su SHA-256. Hay dos tipos de titular:
  - `citizen`: solo DNI, siempre con `identityVerified: false`. Guard: `CitizenSessionGuard`.
  - `worker`: DNI y contraseña con Argon2id, con rol `OPERATOR | SUPERVISOR | ADMIN`. Guards: `WorkerSessionGuard` + `RolesGuard` + `@Roles(...)`.
- Los DNI y las IP del límite de intentos se guardan solo como HMAC-SHA-256 (`AUTH_HMAC_SECRET`). Cambiar ese secreto impide encontrar los registros por DNI. Nunca se guardan ni se registran en logs DNI, contraseñas o tokens en texto visible.
- Los endpoints que modifican datos agregan `CitizenOriginGuard`, que exige que la cabecera `Origin` sea igual a `WEB_ORIGIN` (defensa contra CSRF). Úsalo en todo POST/PATCH/DELETE nuevo.

**La creación de incidencias está bloqueada a propósito.** `IncidentsService` responde HTTP 503 salvo que se cumplan *todas* estas condiciones: `NODE_ENV=development`, `INCIDENT_CREATION_MODE=local-sandbox`, el UUID interno del ciudadano figura en `INCIDENT_LOCAL_SANDBOX_CITIZEN_IDS` y la conexión a la base es local (`localhost`/`127.0.0.1:3306/bagua_limpia_dev`). `INCIDENT_CREATION_ENABLED=true` por sí solo no hace nada (interruptor heredado). No se debe debilitar este bloqueo: el envío real requiere una verificación de identidad autorizada que todavía no existe. Los envíos son idempotentes (`INCIDENT_IDEMPOTENCY_TTL_HOURS`).

**Las fotografías** se guardan fuera de MySQL (en la base solo van los metadatos en `evidence`) mediante `IncidentPhotoStorage`. El almacenamiento está apagado salvo que `INCIDENT_PHOTO_STORAGE=local` y `INCIDENT_PHOTO_LOCAL_DIR` apunte a una carpeta fuera de cualquier directorio público. Las fotos solo se sirven por los endpoints autenticados `/:code/photo` (`protected-incident-photo.tsx` en la web). Las variables S3 están en `.env.example`, pero S3 no está implementado.

**Ubicaciones**: la geocodificación (Nominatim) pasa por la API (`citizen/incidents/locations/search|reverse`) y nunca se llama desde el navegador. `location-policy.ts` controla el área permitida.

**La predicción** permanece desactivada (`PREDICTION_SYSTEM_ENABLED=false`, `PREDICTION_MODE=disabled|descriptive|predictive`) hasta contar con aprobación institucional. No es una funcionalidad actual.

## Reglas de base de datos

- Fuente de verdad: `apps/api/prisma/schema.prisma`, `apps/api/prisma.config.ts` y `apps/api/prisma/migrations-mysql/` (el único historial de migraciones activo).
- `apps/api/prisma/migrations/` es el historial antiguo de PostgreSQL y se conserva solo como referencia. Nunca se le agregan migraciones ni se mezclan ambos.
- Una migración aplicada nunca se modifica; se crea una nueva. Los datos de demostración deben marcarse como sintéticos. Lee `docs/BASE_DATOS.md` antes de cambiar el esquema.

## Más documentación

`README.md`, `TECNOLOGIAS.md`, `docs/BASE_DATOS.md`, `docs/AUTENTICACION.md`, `docs/IDENTIDAD_VISUAL.md` (paleta de colores y uso de las mascotas para trabajo de interfaz).
