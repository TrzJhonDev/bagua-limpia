# Bagua Limpia

Plataforma web para registrar, ubicar y gestionar incidencias de limpieza pública de la Municipalidad Provincial de Bagua.

## Estado

Primera base técnica del proyecto:

- portal ciudadano responsive;
- panel administrativo inicial;
- API NestJS con comprobación de salud;
- capa de persistencia TypeORM preparada para PostgreSQL/PostGIS;
- entidades, migración inicial y semillas institucionales;
- consulta segura del estado del componente predictivo;
- esquema inicial para PostgreSQL/PostGIS;
- proceso analítico opcional en Python;
- ejecución local sin Docker.

## Requisitos

- Node.js LTS compatible con las dependencias instaladas;
- pnpm;
- PostgreSQL con PostGIS;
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

## Base de datos nativa, sin Docker

1. Instalar PostgreSQL y PostGIS como servicios del sistema.
2. Crear una base vacía llamada `bagua_limpia`.
3. Reemplazar la contraseña de ejemplo en `DATABASE_URL`.
4. Establecer `DATABASE_ENABLED=true`.
5. Ejecutar la migración:

```powershell
pnpm --filter @bagua-limpia/api db:migration:run
```

Para consultar o revertir migraciones:

```powershell
pnpm --filter @bagua-limpia/api db:migration:show
pnpm --filter @bagua-limpia/api db:migration:revert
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
