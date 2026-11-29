# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Proyecto

Bagua Limpia: plataforma municipal (Municipalidad Provincial de Bagua, Perú) donde la ciudadanía reporta incidencias de limpieza pública y el personal municipal las gestiona. Todos los textos visibles, la documentación, los mensajes de error y los scopes de commits están en **español**. Los textos nuevos de la interfaz y la documentación deben seguir en español.

Monorepositorio con pnpm y Turborepo. El workspace contiene solo `apps/*`. No existe `packages/` a propósito; no se deben crear paquetes compartidos sin una reutilización real.

- `apps/web`: Next.js (App Router) y React, puerto 3000. CSS global simple (`src/app/globals.css`), Leaflet para mapas (con `leaflet.markercluster` y `leaflet.heat` en `/admin/mapa`; ambos se registran sobre el `window.L` global, por eso se cargan después de Leaflet) e íconos de lucide-react. No usa Tailwind, Zod, React Query, Axios, etc. No se deben incorporar ni documentar bibliotecas que no estén instaladas (ver `TECNOLOGIAS.md`).
- `apps/api`: API REST con NestJS, puerto 3001, prefijo global `/api`. Prisma 7 y PostgreSQL en Neon mediante `@prisma/adapter-neon` (el adaptador se elige solo en `src/prisma/database-adapter.ts`).
- `services/prediction`: componente opcional en Python 3.12 (pandas/scikit-learn, pytest, ruff). Está desactivado por defecto y no forma parte de `pnpm dev`.
- `infrastructure/scripts/*.ps1`: scripts operativos para Windows (iniciar desarrollo, crear administrador, restablecer contraseña del personal, verificar requisitos).

## Comandos

Se ejecutan desde la raíz del repositorio (el entorno principal de desarrollo es Windows con PowerShell).

```powershell
Copy-Item .env.example .env; pnpm install --frozen-lockfile; pnpm auth:init-secret   # preparación inicial
pnpm dev            # web y api (los scripts raíz usan `pnpm -r`; Windows bloquea el ejecutable de Turbo)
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

Cuentas del personal: `infrastructure/scripts/create-admin.ps1` (pregunta el rol: ADMIN, SUPERVISOR u OPERATOR; solo base local) y `reset-worker-password.ps1` (envuelven los scripts tsx `auth:create-admin` y `auth:reset-password` de la api). En el panel, los administradores invitan y gestionan el personal en `/admin/personal` (módulo `workers` de la API); la persona activa su cuenta en `/admin/activar`. Datos de carga para el mapa: `pnpm --filter @bagua-limpia/api db:seed:synthetic -- 3000` (`-- --limpiar` para borrarlos).

## Arquitectura

**La web nunca accede a la base de datos.** La autenticación, la autorización, las reglas de negocio y la persistencia están en la API. La web llama a la API directamente con `fetch(`${NEXT_PUBLIC_API_URL}/...`, { credentials: "include" })` desde componentes de cliente. Los componentes de servidor protegen las rutas con `apps/web/src/lib/server-auth.ts` (`requireCitizen` / `requireWorker` / `requireAdministrator`), que reenvían las cookies a `GET /api/auth/session` y redirigen si falla.

Áreas de rutas: `/` (portada pública y acceso ciudadano con DNI), `/ciudadano/*` (portal ciudadano: reportes y detalle por código), `/admin/*` (personal: panel, incidencias, categorías, configuración; `/admin/login`).

**Advertencia sobre la versión de Next.js** (de `apps/web/AGENTS.md`): la versión instalada tiene cambios incompatibles respecto de lo que Claude conoce por su entrenamiento. Antes de escribir código de Next, lee la guía correspondiente en `apps/web/node_modules/next/dist/docs/`. `next dev` vuelve a agregar ese bloque a `AGENTS.md` (y modifica `next-env.d.ts`), así que esos cambios en el diff son ruido esperado.

**Módulos de la API** (`apps/api/src`): `auth`, `incidents`, `identity`, `legal`, `workers`, `citizen-recovery`, `reports`, `predictions`, `health`, `feature-flags`, `prisma`, `config`, `common`.
- Las variables de entorno se validan al arrancar en `config/environment.ts` (se cargan desde `../../.env` y luego `apps/api/.env`). Las variables nuevas se agregan ahí y en `.env.example`.
- El `ValidationPipe` global usa `whitelist` y `forbidNonWhitelisted`, así que todo campo de una solicitud debe declararse en un DTO con class-validator.
- La autenticación usa sesiones en el servidor. El navegador recibe un token aleatorio en una cookie HttpOnly y la base guarda solo su SHA-256. Hay dos tipos de titular:
  - `citizen`: entra con DNI + PIN; `identityVerified` es `true` solo si `citizens.identity_verified_at` está definido (ver Verificación de identidad). Guard: `CitizenSessionGuard`.
  - `worker`: DNI y contraseña con Argon2id, con rol `OPERATOR | SUPERVISOR | ADMIN`. Guards: `WorkerSessionGuard` + `RolesGuard` + `@Roles(...)`.
- Los DNI y las IP del límite de intentos se guardan solo como HMAC-SHA-256 (`AUTH_HMAC_SECRET`). Cambiar ese secreto impide encontrar los registros por DNI. Nunca se guardan ni se registran en logs DNI, contraseñas o tokens en texto visible.
- Los endpoints que modifican datos agregan `CitizenOriginGuard`, que exige que la cabecera `Origin` sea igual a `WEB_ORIGIN` (defensa contra CSRF). Úsalo en todo POST/PATCH/DELETE nuevo.

**La creación de incidencias por ciudadanos está bloqueada a propósito.** Depende de `INCIDENT_CREATION_MODE` (`resolveCitizenCreation` en `IncidentsService`):
- `verified-citizens`: solo ciudadanos con identidad verificada (módulo `identity`). Solo `reniec-pide` cuenta como validación real: si se validaron con cualquier otro proveedor (`simulated`, `apisperu` o un valor desconocido), únicamente con `NODE_ENV=development` y la base local, y como datos sintéticos. La validación del entorno impide `IDENTITY_VERIFICATION_PROVIDER=simulated` en producción; `reniec-pide` es un espacio reservado que aún responde 503.
- `local-sandbox`: responde HTTP 503 salvo que se cumplan *todas* estas condiciones: `NODE_ENV=development`, `INCIDENT_CREATION_MODE=local-sandbox`, el UUID interno del ciudadano figura en `INCIDENT_LOCAL_SANDBOX_CITIZEN_IDS` y la base es de desarrollo verificada (`config/development-database.ts`: NODE_ENV=development, base llamada exactamente `bagua_limpia_dev` y, si el servidor es remoto como Neon, `DEVELOPMENT_DATABASE_ALLOW_REMOTE=true`; la API comprueba además `SELECT current_database()`). `INCIDENT_CREATION_ENABLED=true` por sí solo no hace nada (interruptor heredado). No se debe debilitar este bloqueo: el envío real requiere una verificación de identidad autorizada que todavía no existe. Los envíos son idempotentes (`INCIDENT_IDEMPOTENCY_TTL_HOURS`).

**Cuenta ciudadana** (`identity/citizen-registration.service.ts`, `auth/auth.service.ts`, `legal/`): una cuenta solo se crea tras validar el DNI con el proveedor, elegir un PIN de 6 números (`auth/pin-policy.ts` rechaza los obvios) y aceptar los documentos legales vigentes; el ingreso es DNI + PIN (`AuthCryptoService.hashPin/verifyPin`: HMAC con `AUTH_HMAC_SECRET` + Argon2id). El rate limit cuenta solo intentos fallidos. Los documentos legales (`legal-documents.ts`) llevan versión y huella SHA-256, se registran en `legal_acceptances`, y la API no arranca en producción con `draft: true`. Al subir la versión de un documento, `resolveCitizenCreation` bloquea el registro de incidencias hasta que se acepte (`/ciudadano/terminos`). El PIN olvidado se restablece solo en ventanilla (`citizen-recovery`): supervisión o administración emiten en `/admin/restablecer-pin` un código de un solo uso (24 h, solo su HMAC en `citizen_pin_resets`) y la persona lo canjea en `POST /auth/citizen/pin-reset`, lo que cierra todas sus sesiones.

**Alta del personal por invitación** (`apps/api/src/workers`): `POST /admin/workers` crea la cuenta inactiva con una contraseña aleatoria y un código de activación de un solo uso (10 caracteres, 72 h, solo se guarda su HMAC en `worker_invitations`); el administrador nunca conoce contraseñas. El nombre sale de `IdentityVerificationService.lookupPerson` (vista previa en `POST /admin/workers/lookup`), y solo si el proveedor no puede validar se acepta el escrito a mano, marcado como no validado. La persona activa en `POST /auth/worker/activate` (DNI + código + contraseña propia + compromisos `staff-terms`); todos los fallos responden el mismo mensaje y cuentan como intentos fallidos. Desactivar anula los códigos pendientes; una cuenta nunca activada no se reactiva sin su código. Ya no existe la contraseña temporal fijada por el administrador.

**Registro por el personal** (`POST /api/admin/incidents`, `createByStaff`): es la vía para datos reales mientras no exista la verificación ciudadana. Guarda `source` y `reportedByWorkerId`, y marca `isSynthetic` cuando `NODE_ENV !== "production"`.

**Gestión operativa**: una sola asignación activa por incidencia (`IncidentAssignment`), atenciones en `Intervention`. Reglas en `updateAdminIncidentStatus`: En proceso exige responsable; Resuelta exige una atención `COMPLETED` registrada después de la última reapertura; Rechazada exige motivo interno. Los operarios solo registran atenciones de lo que tienen asignado. El responsable inicia la atención (`POST :code/start`: Verificada o Reabierta → En proceso); al registrar una atención `COMPLETED` la incidencia queda «por confirmar» (`GET pending-confirmation`), y supervisión la cierra o la devuelve (`POST :code/return`, evento interno En proceso → En proceso que reinicia el conteo de atenciones). La lógica está en `incident-completion.ts`. Flujo completo: `docs/FLUJO_INCIDENCIAS.md`.

**Verificación de identidad** (`apps/api/src/identity`): interfaz `IdentityVerificationProvider` con proveedores `disabled`, `simulated` (el dígito verificador correcto es el último dígito del DNI; `99999999` simula una caída), `apisperu` (consulta de terceros, solo desarrollo: `GET /api/v1/dni/{dni}` con `Authorization: Bearer`, compara `codVerifica` (número) o `codVerificaLetra` (letra); token en `APISPERU_TOKEN`; cuenta cada consulta contra `APISPERU_MONTHLY_QUOTA`, 1000 en el plan gratuito; la validación del entorno lo prohíbe en producción) y `reniec-pide` (pendiente de convenio por la PIDE). El dígito verificador del DNI se calcula con una fórmula pública, así que no es un secreto: con `apisperu` y `simulated` el nivel es «DNI validado» (`assurance: "dni-validated"`); solo `reniec-pide` puede dar «identidad verificada». `pnpm --filter @bagua-limpia/api auth:probe-apisperu` consulta tu cuenta mostrando solo nombres de campos, nunca valores; con apisperu prueba solo con tu propio DNI. Solo se guarda `citizens.identity_verified_at` y el nombre del proveedor; nunca nombres u otros datos devueltos.

**Las fotografías** se guardan fuera de la base de datos (en la base solo van los metadatos en `evidence`) mediante `IncidentPhotoStorage`. El almacenamiento está apagado salvo que `INCIDENT_PHOTO_STORAGE=local` y `INCIDENT_PHOTO_LOCAL_DIR` apunte a una carpeta fuera de cualquier directorio público. Las fotos solo se sirven por los endpoints autenticados `/:code/photo` (`protected-incident-photo.tsx` en la web). Las variables S3 están en `.env.example`, pero S3 no está implementado.

**Ubicaciones**: la geocodificación (Nominatim) pasa por la API (`citizen/incidents/locations/search|reverse`) y nunca se llama desde el navegador. `location-policy.ts` controla el área permitida.

**La predicción** permanece desactivada por defecto (`PREDICTION_SYSTEM_ENABLED=false`, `PREDICTION_MODE=disabled|descriptive|predictive`) hasta contar con aprobación institucional. Existe el flujo completo con datos **sintéticos**: sembrador `db:seed:prediccion`, entrenador Python en `services/prediction` (solo base `bagua_limpia_dev`, nunca en Vercel), módulo `predictions` de la API (solo lectura y aprobación por un administrador; una versión nueva nunca se activa sola) y las pantallas `/admin/prediccion` y `/admin/sectores`. La unidad de predicción son 92 zonas de cuadras vecinas (378 cuadras trazadas con las calles de OpenStreetMap dentro de la ciudad de Bagua; no son límites administrativos), generadas con `services/prediction/tools/build_blocks.py` y guardadas en la tabla `sectors`. Detalle en `docs/PREDICCION.md`.

## Reglas de base de datos

- Fuente de verdad: `apps/api/prisma/schema.prisma`, `apps/api/prisma.config.ts` y `apps/api/prisma/migrations-postgresql/` (el único historial de migraciones activo; migración base `20261116020000_postgresql_baseline`). Prisma CLI usa `DIRECT_URL` (sin pooler) y la API `DATABASE_URL` (con pooler).
- `apps/api/prisma/migrations-mysql/` (MySQL) y `apps/api/prisma/migrations/` (PostgreSQL original) se conservan solo como referencia. Nunca se les agregan migraciones ni se mezclan con el activo.
- Todas las dependencias están fijadas a versiones exactas (sin `latest`) para que una instalación no cambie de versión sin avisar.
- Una migración aplicada nunca se modifica; se crea una nueva. Los datos de demostración deben marcarse como sintéticos. Lee `docs/BASE_DATOS.md` antes de cambiar el esquema.

## Más documentación

`README.md`, `TECNOLOGIAS.md`, `docs/FLUJO_INCIDENCIAS.md` (quién hace qué en cada estado), `docs/METRICAS_Y_REPORTES.md` (métricas, cómo se calculan y exportación), `docs/DESPLIEGUE_VERCEL.md` (publicar web y API en Vercel como entorno de pruebas), `docs/BASE_DATOS.md`, `docs/AUTENTICACION.md`, `docs/PREDICCION.md` (módulo de predicción: datos, entrenamiento, aprobación), `docs/IDENTIDAD_VISUAL.md` (paleta de colores y uso de las mascotas para trabajo de interfaz).
