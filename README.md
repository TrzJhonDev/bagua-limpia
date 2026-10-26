# Bagua Limpia

Plataforma web de la Municipalidad Provincial de Bagua para el registro y la gestión de incidencias de limpieza pública.

## Arquitectura actual

- `apps/web`: interfaz Next.js y React para ciudadanía y personal municipal.
- `apps/api`: API NestJS, autenticación, autorización, reglas de negocio y acceso a datos.
- `apps/api/prisma/schema.prisma`: modelo de datos activo.
- `apps/api/prisma/migrations-mysql`: historial de migraciones activo para MySQL.
- `services/prediction`: componente Python opcional, desactivado por defecto.
- `infrastructure/scripts`: utilidades operativas de PowerShell.
- `scripts`: utilidades internas invocadas por los paquetes.
- `docs`: documentación especializada de base de datos, autenticación e identidad visual.

No existen paquetes compartidos porque actualmente no hay código reutilizado que justifique esa capa.

## Requisitos

- Node.js compatible con el lockfile.
- pnpm `11.25.0`.
- MySQL 8 para usar persistencia local.
- Python 3.12 o posterior solamente para el componente predictivo opcional.

## Preparación local

Todos los comandos se ejecutan desde la raíz del repositorio.

```powershell
Copy-Item .env.example .env
pnpm install --frozen-lockfile
pnpm auth:init-secret
```

Configura el `.env` local sin incorporar credenciales a Git. La web usa `http://localhost:3000` y la API `http://localhost:3001/api`.

## Desarrollo

```powershell
# Web y API simultáneamente
pnpm dev

# Solo una aplicación
pnpm dev:web
pnpm dev:api
```

En Windows también puede utilizarse `infrastructure/scripts/start-development.ps1`.

## Validación

```powershell
pnpm typecheck
pnpm test
pnpm build
```

La prueba web disponible actualmente solo informa que las pruebas automatizadas de interfaz están pendientes. La API sí dispone de pruebas unitarias ejecutables.

## Base de datos

MySQL es el único motor activo. La configuración de Prisma apunta exclusivamente a `apps/api/prisma/migrations-mysql`.

```powershell
pnpm db:generate
pnpm db:migrate:status
pnpm db:migrate:deploy

# Solo para crear una migración nueva durante desarrollo controlado
pnpm db:migrate:dev
```

No se debe ejecutar `db:migrate:dev` contra una base compartida o productiva. Consulta [docs/BASE_DATOS.md](docs/BASE_DATOS.md) antes de modificar el esquema.

## Seguridad y estado funcional

- Las sesiones se almacenan en el servidor; el navegador recibe una cookie `HttpOnly`.
- Los DNI se protegen con HMAC y las contraseñas del personal con Argon2id.
- Una sesión ciudadana no demuestra identidad real.
- La creación de incidencias permanece bloqueada con HTTP `503`, salvo en el modo `local-sandbox` explícito para cuentas sintéticas y MySQL local verificado.
- `INCIDENT_CREATION_ENABLED=true` no habilita publicaciones; el modo local tampoco convierte una sesión ciudadana en identidad verificada ni representa un envío al municipio.
- El componente predictivo permanece desactivado hasta contar con autorización institucional, datos suficientes y un modelo aprobado.

## Documentación

- [Tecnologías y responsabilidades](TECNOLOGIAS.md)
- [Base de datos y migraciones](docs/BASE_DATOS.md)
- [Autenticación y seguridad](docs/AUTENTICACION.md)
- [Identidad visual](docs/IDENTIDAD_VISUAL.md)
