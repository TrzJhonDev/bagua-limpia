# Tecnologías del sistema Bagua Limpia

## 1. Decisión arquitectónica

Bagua Limpia se desarrollará como un **monolito modular en un monorepositorio**, con la interfaz web, la API y el componente analítico separados por responsabilidades.

Esta arquitectura permite:

- Mantener una sola solución fácil de desplegar y administrar.
- Separar la interfaz de las reglas de negocio y la persistencia.
- Desactivar el componente predictivo sin afectar el sistema principal.
- Incorporar nuevos módulos sin comenzar con la complejidad de los microservicios.
- Compartir tipos, validaciones y componentes entre aplicaciones.

```text
Usuarios
   |
   v
Aplicación web Next.js
   |
   v
API REST NestJS
   |----------------------|
   v                      v
PostgreSQL/PostGIS    Almacenamiento S3
   |
   v
Componente predictivo Python (opcional)
```

## 2. Tecnologías principales

| Área | Tecnología | Finalidad |
|---|---|---|
| Lenguaje principal | TypeScript | Utilizar tipado estático en frontend, backend y contratos compartidos. |
| Frontend | Next.js con React y App Router | Construir el portal ciudadano y el panel administrativo. |
| Estilos | Tailwind CSS | Crear una interfaz adaptable, accesible y consistente. |
| Componentes accesibles | Radix UI | Proporcionar primitivas accesibles para diálogos, menús y controles. |
| Iconos | Lucide React | Mantener una iconografía clara y uniforme. |
| Formularios | React Hook Form | Administrar formularios y sus estados eficientemente. |
| Validación | Zod | Validar datos en la interfaz y compartir contratos con la API. |
| Consultas desde el frontend | TanStack Query | Gestionar caché, carga, errores y sincronización con la API. |
| Backend | NestJS | Implementar reglas de negocio, autenticación, permisos y auditoría. |
| API | REST con OpenAPI | Exponer contratos documentados para la aplicación y futuras integraciones. |
| Acceso a datos | Prisma ORM 7 | Modelar entidades y relaciones, generar un cliente tipado y administrar migraciones hacia Neon. |
| Base de datos | PostgreSQL | Almacenar información transaccional y conocimiento institucional. |
| Datos geográficos | PostGIS | Realizar consultas espaciales, búsquedas por sector y análisis territorial. |
| Mapas | MapLibre GL JS | Mostrar mapas interactivos, marcadores y sectores. |
| Archivos | MinIO en desarrollo y almacenamiento compatible con S3 en producción | Conservar fotografías y evidencias fuera de la base de datos. |
| Analítica y ML | Python, pandas y scikit-learn | Preparar datos, entrenar modelos y generar estimaciones de riesgo. |
| Serialización de modelos | joblib | Guardar artefactos versionados de modelos aprobados. |
| Ejecución de servicios | Node.js con PM2 y Python con entorno virtual | Ejecutar y supervisar directamente la aplicación. |
| Proxy HTTPS | Caddy o Nginx | Terminar conexiones HTTPS y enrutar web y API. |

Las versiones concretas se fijarán al inicializar el proyecto, seleccionando versiones estables con soporte vigente y registrándolas en los archivos de dependencias.

## 3. Frontend

La aplicación web utilizará:

- **Next.js y React** para las rutas públicas y administrativas.
- **TypeScript** en modo estricto.
- **Tailwind CSS** para el sistema visual responsive.
- **Radix UI** solamente como base de componentes que requieran comportamiento accesible.
- **Lucide React** para iconos.
- **React Hook Form y Zod** para formularios y validaciones.
- **TanStack Query** para comunicarse con la API.
- **MapLibre GL JS** para mapas.

El frontend contendrá dos áreas principales:

```text
Portal ciudadano
├── Identificación
├── Registro de incidencia
├── Fotografía
├── Ubicación
└── Seguimiento

Panel administrativo
├── Dashboard
├── Reportes
├── Mapa
├── Intervenciones
├── Lecciones aprendidas
├── Indicadores
├── Riesgo semanal (opcional)
├── Usuarios y roles
└── Configuración de módulos
```

## 4. Backend

La API se implementará con **NestJS** y se organizará en módulos:

```text
auth
usuarios
roles
ciudadanos
incidencias
categorias
evidencias
ubicaciones
sectores
asignaciones
intervenciones
historial-estados
lecciones-aprendidas
indicadores
predicciones
configuracion
auditoria
notificaciones
```

NestJS será la única puerta de acceso a la base de datos y al componente predictivo. Next.js no se conectará directamente a PostgreSQL ni al proceso Python.

## 5. Base de datos

Se utilizará **PostgreSQL con PostGIS**.

Entidades principales:

- ciudadanos;
- trabajadores;
- usuarios;
- roles y permisos;
- incidencias;
- categorías;
- evidencias;
- ubicaciones;
- sectores;
- asignaciones;
- historial de estados;
- intervenciones;
- lecciones aprendidas;
- lotes de importación;
- modelos predictivos;
- evaluaciones de modelos;
- predicciones;
- decisiones humanas;
- configuración de módulos;
- auditoría.

Las fotografías no se almacenarán como binarios dentro de PostgreSQL. La base de datos conservará sus metadatos y la referencia segura al almacenamiento de objetos.

## 6. Mapas y geocodificación

Se utilizará **MapLibre GL JS** para la representación del mapa.

El proveedor de mapas y geocodificación deberá poder cambiarse mediante configuración. La aplicación no dependerá permanentemente de una URL incrustada en el código.

Para desarrollo se podrá utilizar un proveedor basado en OpenStreetMap respetando sus atribuciones y límites. En producción deberá contratarse un proveedor adecuado o desplegarse infraestructura propia si el volumen de consultas lo exige.

La API actuará como intermediaria para:

- proteger credenciales de proveedores;
- aplicar límites de solicitudes;
- almacenar búsquedas frecuentes en caché;
- registrar errores;
- cambiar de proveedor sin modificar el frontend.

## 7. Fotografías y evidencias

Se utilizará almacenamiento compatible con la API S3:

- **MinIO** para desarrollo local o instalaciones internas.
- Un servicio S3 compatible autorizado para producción.

Antes de guardar una imagen, el servidor deberá:

- comprobar el tipo real del archivo;
- limitar su tamaño y dimensiones;
- generar un nombre no predecible;
- eliminar metadatos EXIF cuando corresponda;
- crear una versión optimizada o miniatura;
- impedir la ejecución de archivos cargados;
- registrar quién y cuándo realizó la carga.

## 8. Autenticación y seguridad

### Personal municipal

- Sesiones administradas por el servidor.
- Cookies `HttpOnly`, `Secure` y `SameSite`.
- Contraseñas protegidas mediante **Argon2id**.
- Control de acceso basado en roles y permisos.
- Límite de intentos de autenticación.
- Segundo factor opcional para administradores y supervisores.
- Registro de accesos y operaciones sensibles.

### Ciudadanos

El DNI no se considerará una prueba suficiente de identidad. El mecanismo definitivo podrá utilizar:

- validación mediante un servicio autorizado;
- código de un solo uso;
- código privado de seguimiento;
- controles contra automatización y reportes abusivos.

No se realizará una integración con RENIEC sin autorización técnica, contractual y legal.

## 9. Componente predictivo opcional

El componente predictivo se implementará con:

- Python;
- pandas;
- scikit-learn;
- joblib;
- scripts o trabajadores programados para procesamiento por lotes.

Inicialmente no se requiere predicción en tiempo real. Un proceso periódico podrá leer datos autorizados, generar estimaciones y almacenar los resultados en PostgreSQL.

### Modos de funcionamiento

```text
DISABLED
No se entrenan modelos ni se generan o muestran predicciones.

DESCRIPTIVE
Se muestran históricos, mapas, recurrencias e indicadores, sin estimaciones futuras.

PREDICTIVE
Se muestran probabilidades y niveles de riesgo generados por un modelo aprobado.
```

La predicción solo estará disponible cuando se cumplan simultáneamente estas condiciones:

1. La infraestructura permite ejecutar el componente.
2. La entidad ha autorizado su uso.
3. Un administrador autorizado lo ha habilitado.
4. Los datos alcanzan los criterios mínimos de calidad.
5. Existe un modelo evaluado y aprobado.

### Configuración persistente

```text
system_features
├── feature_key
├── mode
├── approved_by
├── changed_by
├── change_reason
└── changed_at
```

También existirá un interruptor técnico de despliegue:

```env
PREDICTION_SYSTEM_ENABLED=false
```

La API calculará la habilitación efectiva. Ocultar la opción en el frontend no será suficiente.

### Comportamiento cuando esté desactivado

- El menú no mostrará la pantalla de riesgo semanal.
- La API rechazará las operaciones predictivas.
- No se ejecutarán tareas de entrenamiento o inferencia.
- No se cargará el modelo en memoria.
- El dashboard descriptivo seguirá funcionando.
- Los reportes, mapas, intervenciones y lecciones continuarán disponibles.
- Las predicciones históricas se conservarán para auditoría, pero no se mostrarán como vigentes.
- Un fallo del proceso Python no interrumpirá el sistema principal.

## 10. Pruebas y calidad

| Tipo | Tecnología |
|---|---|
| Pruebas unitarias de TypeScript | Vitest o Jest |
| Pruebas de API | Jest y Supertest |
| Pruebas de interfaz y flujos | Playwright |
| Accesibilidad automatizada | axe-core |
| Calidad de código | ESLint y Prettier |
| Pruebas del modelo | pytest y métricas de scikit-learn |

Las pruebas mínimas cubrirán:

- registro y seguimiento de incidencias;
- permisos por rol;
- cambios de estado y auditoría;
- carga segura de imágenes;
- consultas geográficas;
- activación y desactivación del módulo predictivo;
- continuidad del sistema cuando Python no esté disponible;
- navegación mediante teclado y tamaños táctiles adecuados.

## 11. Observabilidad y operación

- **Pino** para registros estructurados del backend.
- **OpenTelemetry** para métricas y trazas cuando la infraestructura lo permita.
- Monitoreo de disponibilidad, errores y tareas programadas.
- Copias de seguridad automáticas de PostgreSQL.
- Versionado y políticas de retención para evidencias.
- Pruebas periódicas de restauración.
- Ambientes separados de desarrollo, pruebas y producción.

## 12. Herramientas de desarrollo

- Git para control de versiones.
- pnpm para administrar dependencias y el monorepositorio.
- Turborepo para coordinar compilación, pruebas y caché entre aplicaciones.
- Visual Studio Code como editor recomendado.
- Scripts de PowerShell para iniciar y comprobar los servicios locales.
- PostgreSQL instalado como servicio del sistema.
- Entorno virtual de Python para aislar las dependencias analíticas.
- Variables de entorno validadas al iniciar cada aplicación.
- Integración continua para ejecutar compilación, análisis y pruebas.

## 13. Estructura prevista del repositorio

```text
bagua-limpia/
├── apps/
│   ├── web/                 # Next.js
│   └── api/                 # NestJS
├── services/
│   └── prediction/          # Python, pandas y scikit-learn
├── packages/
│   ├── ui/                  # Componentes compartidos
│   ├── contracts/           # Esquemas y tipos
│   ├── config/              # Configuración compartida
│   └── eslint-config/
├── database/
│   ├── migrations/
│   └── seeds/
├── infrastructure/
│   ├── scripts/              # Instalación, inicio, respaldo y restauración
│   └── proxy/
├── docs/
├── tests/
├── .env.example
├── pnpm-workspace.yaml
└── README.md
```

## 14. Tecnologías que no se utilizarán inicialmente

- Microservicios para cada módulo.
- Kubernetes.
- Aplicaciones móviles nativas.
- Bases de datos NoSQL como almacenamiento principal.
- Predicción en tiempo real.
- Automatización de decisiones municipales.
- Entrenamiento con datos sintéticos para producir conclusiones reales.

Estas tecnologías solo se evaluarán posteriormente si existe una necesidad demostrada.

## 15. Resumen del stack

```text
Frontend:       Next.js + React + TypeScript + Tailwind CSS
Backend:        NestJS + REST + OpenAPI
Base de datos:  Neon PostgreSQL + PostGIS + Prisma ORM 7
Mapas:          MapLibre GL JS
Archivos:       MinIO / almacenamiento S3 compatible
Predicción:     Python + pandas + scikit-learn + joblib
Seguridad:      Sesiones seguras + Argon2id + RBAC + auditoría
Pruebas:        Vitest/Jest + Supertest + Playwright + pytest
Despliegue:     Node.js/PM2 + Python venv + PostgreSQL + Caddy/Nginx
Operación:      Pino + copias de seguridad + monitoreo
```

La aplicación principal deberá permanecer completamente funcional cuando el componente predictivo esté desactivado o no disponible.
