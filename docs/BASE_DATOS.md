# Base de datos de Bagua Limpia

## Alcance

La API utiliza PostgreSQL con PostGIS alojado en Neon mediante Prisma ORM 7. Todos los cambios de estructura deben registrarse mediante migraciones revisables.

## Configuración

```env
DATABASE_ENABLED=false
DATABASE_URL=postgresql://neondb_owner:change_me@ep-example-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require
DIRECT_URL=postgresql://neondb_owner:change_me@ep-example.us-east-2.aws.neon.tech/neondb?sslmode=require
```

- `DATABASE_ENABLED`: inicia la conexión al establecerse en `true`.
- `DATABASE_URL`: endpoint agrupado (`-pooler`) utilizado por la API.
- `DIRECT_URL`: endpoint directo utilizado por Prisma CLI para migraciones.

La API rechaza el inicio si la persistencia está habilitada y las URLs conservan la contraseña `change_me`, o si el endpoint de ejecución no pertenece a Neon.

## Migraciones

```powershell
pnpm --filter @bagua-limpia/api db:migration:status
pnpm --filter @bagua-limpia/api db:migration:run
pnpm --filter @bagua-limpia/api db:migration:create
```

La migración inicial de Prisma crea:

- extensiones PostGIS y pgcrypto;
- tipos enumerados para roles, estados y modos de funciones;
- tablas operativas, analíticas y de auditoría;
- índices geográficos y de consulta;
- roles y categorías iniciales;
- configuración predictiva desactivada.

## Datos iniciales

Se incluyen únicamente catálogos conocidos por el documento del proyecto:

- operador municipal;
- supervisor;
- administrador;
- categorías de incidencias documentadas.

No se cargan sectores ficticios. Los nombres y polígonos deberán provenir de una fuente municipal validada. Cuando se requieran demostraciones, cada registro correspondiente debe marcarse con `is_synthetic=true`.

## Reglas

- Las fotografías permanecen fuera de PostgreSQL; la tabla `evidence` conserva metadatos y referencias.
- El DNI ciudadano se guarda como valor protegido, nunca como texto visible.
- Solo puede existir una asignación activa por incidencia.
- Cada cambio de estado genera historial.
- `synchronize` debe permanecer desactivado en todos los ambientes.
- Las migraciones aplicadas no se modifican después de llegar a un ambiente compartido; se crea una migración nueva.
- Las columnas PostGIS y los rangos de PostgreSQL se conservan como tipos `Unsupported` en Prisma y se operan mediante SQL parametrizado.

## Comprobación de salud

`GET /api/health` devuelve uno de estos estados de base de datos:

- `disabled`: la persistencia está preparada pero desactivada.
- `available`: Neon respondió correctamente.
- `unavailable`: Neon está habilitado pero no respondió; la API devuelve HTTP 503 cuando puede procesar la comprobación.

## Respaldo y restauración

Los scripts automáticos de respaldo y restauración se incorporarán en el módulo de calidad y despliegue. Antes de producción se deberá probar la restauración sobre una base vacía y documentar el tiempo de recuperación.
