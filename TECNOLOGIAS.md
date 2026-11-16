# Tecnologías de Bagua Limpia

Este documento describe solamente las tecnologías presentes en el repositorio. Los comandos de uso diario están en [README.md](README.md) y las reglas de persistencia en [docs/BASE_DATOS.md](docs/BASE_DATOS.md).

## Arquitectura

Bagua Limpia es un monorepositorio con dos aplicaciones Node.js y un componente analítico opcional:

```text
Navegador
   |
   v
Next.js / React (apps/web)
   |
   v
NestJS REST (apps/api)
   |
   v
Prisma ORM / PostgreSQL (Neon)

Python (services/prediction)  [opcional y desactivado]
```

La web no accede directamente a la base de datos. La API concentra autenticación, autorización, reglas de negocio y persistencia.

## Workspace y herramientas

| Tecnología | Uso actual |
|---|---|
| Node.js | Runtime de la web, API y scripts del repositorio. |
| pnpm | Instalación reproducible y ejecución de scripts del workspace. |
| Turborepo | Coordinación de desarrollo, typecheck, pruebas y builds. |
| TypeScript | Tipado del frontend y backend. |
| Prettier | Formateo manual mediante el script de la raíz. |

El workspace incluye exclusivamente `apps/*`. No existe un directorio `packages/` porque todavía no hay contratos o componentes compartidos que justifiquen otro paquete.

## Frontend

| Tecnología | Responsabilidad |
|---|---|
| Next.js con App Router | Rutas públicas, ciudadanas y administrativas. |
| React | Componentes, formularios y estados interactivos. |
| TypeScript | Contratos y comprobación estática. |
| CSS global | Identidad visual, diseño adaptable y estados accesibles. |
| Lucide React | Iconografía. |
| Leaflet | Mapas: selector de ubicación ciudadano, detalle de incidencia y mapa general municipal. |
| Leaflet.markercluster | Agrupación de pines cercanos en el modo Operación del mapa general. |
| Leaflet.heat | Mapa de calor del mapa general, a partir de celdas de ~110 m calculadas en la API. |

Las teselas del mapa provienen de OpenStreetMap (`MAP_TILE_URL`), gratuitas con política de uso justo. Antes de producción debe decidirse si se mantienen o se reemplazan por un proveedor o un servidor propio.

No están instalados Tailwind CSS, React Router, Axios, Radix UI, React Hook Form, Zod, TanStack Query ni MapLibre. No deben documentarse como parte activa hasta que exista una necesidad y una incorporación verificable.

## Backend

| Tecnología | Responsabilidad |
|---|---|
| NestJS | Módulos, controladores, guards y servicios. |
| class-validator / class-transformer | Validación de DTO. |
| Cookies de sesión | Autenticación ciudadana y del personal. |
| Argon2id | Hash de contraseñas del personal. |
| HMAC-SHA-256 | Protección de identificadores sensibles. |
| Helmet | Cabeceras HTTP defensivas. |
| Jest y ts-jest | Pruebas unitarias de la API. |

La creación de incidencias por ciudadanos está cerrada en el servicio con HTTP `503`. Una sesión ciudadana no equivale a identidad verificada y ninguna variable de entorno puede habilitar por sí sola la publicación. La validación del DNI ciudadano usa un adaptador de proveedores; en desarrollo puede consultar apisperu.com (servicio de terceros, plan gratuito), nunca en producción. El personal municipal autenticado sí puede registrar incidencias (teléfono, ventanilla o campo), con su canal y autor.

## Persistencia

| Tecnología | Responsabilidad |
|---|---|
| PostgreSQL en Neon | Motor activo de persistencia (plan gratuito en desarrollo). |
| Prisma ORM 7 | Esquema, cliente tipado y migraciones. |
| `@prisma/adapter-neon` | Adaptador de Prisma 7 para Neon (PostgreSQL). |

Fuentes de verdad:

- esquema: `apps/api/prisma/schema.prisma`;
- configuración CLI: `apps/api/prisma.config.ts`;
- migraciones activas: `apps/api/prisma/migrations-postgresql/`.

El historial anterior de PostgreSQL se conserva en `apps/api/prisma/migrations/` solo como referencia histórica y no es ejecutado por la configuración activa.

## Predicción opcional

`services/prediction` contiene una base independiente en Python 3.12 con pandas, scikit-learn, joblib y pytest. El componente está desactivado por defecto y no participa en el arranque de la web o la API.

No se realizan predicciones reales mientras no existan datos autorizados, evaluación del modelo y aprobación institucional.

## Tecnologías no incorporadas

El repositorio no utiliza actualmente microservicios, Docker, Kubernetes, almacenamiento S3, aplicaciones móviles nativas, OpenAPI generado ni una plataforma de observabilidad. Son posibilidades futuras, no dependencias ni capacidades actuales.
