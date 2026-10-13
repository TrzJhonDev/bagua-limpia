# Base de datos de Bagua Limpia

## Alcance

La API utiliza PostgreSQL con PostGIS mediante TypeORM. La aplicación no usa `synchronize`; todos los cambios de estructura deben registrarse mediante migraciones revisables.

## Configuración

```env
DATABASE_ENABLED=false
DATABASE_URL=postgresql://postgres:change_me@localhost:5432/bagua_limpia
DATABASE_SSL=false
DATABASE_POOL_SIZE=10
```

- `DATABASE_ENABLED`: inicia la conexión al establecerse en `true`.
- `DATABASE_URL`: contiene servidor, credenciales y base de datos.
- `DATABASE_SSL`: debe habilitarse cuando el proveedor exija TLS.
- `DATABASE_POOL_SIZE`: limita las conexiones abiertas por la API.

La API rechaza el inicio si la persistencia está habilitada y `DATABASE_URL` conserva la contraseña `change_me`.

## Migraciones

```powershell
pnpm --filter @bagua-limpia/api db:migration:show
pnpm --filter @bagua-limpia/api db:migration:run
pnpm --filter @bagua-limpia/api db:migration:revert
```

La migración inicial se ejecuta dentro de una transacción y crea:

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

## Comprobación de salud

`GET /api/health` devuelve uno de estos estados de base de datos:

- `disabled`: la persistencia está preparada pero desactivada.
- `available`: la consulta de comprobación respondió correctamente.
- `unavailable`: PostgreSQL está habilitado pero no respondió; la API devuelve HTTP 503 cuando puede procesar la comprobación.

## Respaldo y restauración

Los scripts automáticos de respaldo y restauración se incorporarán en el módulo de calidad y despliegue. Antes de producción se deberá probar la restauración sobre una base vacía y documentar el tiempo de recuperación.
