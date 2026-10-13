# Bagua Limpia

Plataforma web para registrar, ubicar y gestionar incidencias de limpieza pública de la Municipalidad Provincial de Bagua.

## Estado

Primera base técnica del proyecto:

- portal ciudadano responsive;
- panel administrativo inicial;
- API NestJS con comprobación de salud;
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
