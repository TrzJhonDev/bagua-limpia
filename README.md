# Bagua Limpia

Plataforma web para registrar, ubicar y gestionar incidencias de limpieza pública de la Municipalidad Provincial de Bagua.

## Estado

Primera base técnica del proyecto:

- portal ciudadano responsive;
- panel administrativo inicial;
- API NestJS con comprobación de salud;
- capa de persistencia Prisma 7 preparada para Neon PostgreSQL/PostGIS;
- entidades, migración inicial y semillas institucionales;
- sesiones seguras para ciudadanía y personal municipal;
- DNI protegido con HMAC, contraseñas Argon2id y control de roles;
- consulta segura del estado del componente predictivo;
- esquema inicial para PostgreSQL/PostGIS;
- proceso analítico opcional en Python;
- ejecución local sin Docker.

## Requisitos

- Node.js LTS compatible con las dependencias instaladas;
- pnpm;
- una base PostgreSQL alojada en Neon con PostGIS habilitado;
- Python 3.12 o posterior para el componente analítico opcional.

## Instalación

```powershell
Copy-Item .env.example .env
pnpm install
pnpm typecheck
pnpm dev
```

La web utiliza `http://localhost:3000` y la API `http://localhost:3001/api`.

La persistencia se mantiene desactivada mientras `DATABASE_ENABLED=false`. Esto permite trabajar en la interfaz antes de instalar PostgreSQL, pero ningún dato se conservará hasta habilitarla.

## Base de datos en Neon, sin Docker ni servidor local

1. Crear el proyecto `bagua-limpia` en Neon.
2. Copiar la URL agrupada de Neon en `DATABASE_URL`.
3. Copiar la URL directa en `DIRECT_URL`.
4. Establecer `DATABASE_ENABLED=true`.
5. Ejecutar la migración de Prisma:

```powershell
pnpm --filter @bagua-limpia/api db:migration:run
```

Para consultar el estado o crear una migración durante el desarrollo:

```powershell
pnpm --filter @bagua-limpia/api db:migration:status
pnpm --filter @bagua-limpia/api db:migration:create
```

La migración crea las extensiones, tipos, tablas, índices, roles, categorías y la configuración inicial del módulo predictivo. Los sectores geográficos no se inventan: se cargarán cuando la municipalidad proporcione límites validados.

## Predicción desactivable

El componente predictivo se inicia desactivado. Su disponibilidad efectiva exige autorización institucional, configuración administrativa, datos suficientes y un modelo aprobado.

```env
PREDICTION_SYSTEM_ENABLED=false
PREDICTION_MODE=disabled
```

Modos admitidos:

- `disabled`: no se generan ni muestran predicciones;
- `descriptive`: se muestran históricos e indicadores, sin estimaciones futuras;
- `predictive`: se permiten estimaciones de un modelo aprobado.

El registro, seguimiento, mapa, intervenciones y lecciones aprendidas deben funcionar aunque Python no esté disponible.

## Estructura

```text
apps/web                 Next.js
apps/api                 NestJS
services/prediction      Python y scikit-learn
database/migrations      PostgreSQL/PostGIS
infrastructure/scripts   Automatización en PowerShell
```

Consulta [TECNOLOGIAS.md](TECNOLOGIAS.md) para conocer las decisiones técnicas completas.
Consulta [docs/AUTENTICACION.md](docs/AUTENTICACION.md) para configurar el acceso y crear el administrador inicial.
