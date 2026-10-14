# Plan de desarrollo modular — Bagua Limpia

## 1. Propósito

Este documento organiza la construcción de Bagua Limpia por módulos completos y verificables. Cada módulo debe integrar, cuando corresponda, interfaz web, API, base de datos, seguridad y pruebas. El objetivo es evitar pantallas aisladas o funcionalidades simuladas que no estén conectadas al sistema real.

La aplicación se ejecutará sin Docker. El componente predictivo permanecerá desactivado hasta que la entidad lo autorice y existan datos, infraestructura y un modelo aprobados.

## 2. Principios de ejecución

- Construir primero la operación principal: registrar, atender y consultar incidencias.
- Validar los datos tanto en el cliente como en el servidor.
- No considerar el DNI como prueba suficiente de identidad.
- No guardar contraseñas ni DNI sin la protección correspondiente.
- No almacenar fotografías como binarios dentro de PostgreSQL.
- Proteger las operaciones municipales mediante sesiones y permisos.
- Mantener el sistema principal independiente del componente predictivo.
- Separar claramente los datos reales de los datos de demostración.
- Finalizar cada módulo con pruebas, revisión visual y un commit identificable.

## 3. Estado actual

### Implementado

- Identidad visual, colores y recursos gráficos.
- Portada adaptable a diferentes pantallas.
- Flujo visual de acceso ciudadano mediante DNI.
- Acceso visual del personal mediante DNI y contraseña.
- Portal ciudadano inicial.
- Formulario visual de reporte.
- Consulta visual de seguimiento.
- Dashboard municipal inicial.
- Configuración visual del módulo predictivo desactivado.
- Esquema inicial para PostgreSQL y PostGIS.
- Persistencia compartida en Neon mediante Prisma ORM 7.
- Migración inicial aplicada y PostGIS habilitado.
- API básica de salud y consulta de configuración.
- Comprobación de tipos y compilación de producción.

### Pendiente de implementación real

- Autenticación y sesiones.
- Protección de rutas administrativas.
- Registro real de incidencias.
- Fotografías y evidencias.
- Mapa y geolocalización.
- Seguimiento persistente.
- Gestión municipal.
- Roles, permisos y auditoría.
- Indicadores calculados desde datos reales.
- Intervenciones y lecciones aprendidas.
- Pruebas funcionales integrales y despliegue.

## 4. Estrategia de entrega

El trabajo se dividirá en cuatro entregas principales:

1. **Fundación operativa:** persistencia, configuración y seguridad.
2. **MVP ciudadano:** registro, ubicación, evidencia y seguimiento.
3. **Operación municipal:** gestión, estados, asignaciones e indicadores.
4. **Consolidación institucional:** conocimiento, auditoría, calidad y despliegue.

La predicción constituye una fase posterior y no forma parte del MVP operativo.

---

## 5. Módulo 1 — Base de datos y persistencia

### Estado

Completado el 13 de octubre de 2026. La base `neondb` está alojada en Neon, la migración inicial está aplicada y la API comprueba la conexión mediante Prisma ORM 7.

### Objetivo

Conectar la API con PostgreSQL/PostGIS y reemplazar los datos simulados por información persistente.

### Alcance

- Integrar NestJS con Prisma ORM 7 y el adaptador oficial de Neon.
- Validar las variables de entorno al iniciar la API.
- Crear entidades, relaciones y migraciones.
- Implementar repositorios y transacciones.
- Crear datos iniciales de categorías, roles y sectores.
- Incorporar una comprobación de salud de la base de datos.
- Mantener diferenciados los registros reales y sintéticos.

### Entidades iniciales

- Ciudadanos.
- Trabajadores.
- Roles.
- Categorías.
- Sectores.
- Incidencias.
- Evidencias.
- Historial de estados.
- Asignaciones.
- Auditoría.
- Configuración de módulos.

### Dependencias

- PostgreSQL instalado como servicio local.
- Extensiones PostGIS y pgcrypto.
- Variable `DATABASE_URL` válida.

### Criterios de aceptación

- Las migraciones pueden aplicarse sobre una base vacía.
- Los datos permanecen después de reiniciar la API.
- La API informa de manera controlada si la base de datos no está disponible.
- Los datos iniciales se crean sin duplicados.
- Las pruebas de repositorio y migración finalizan correctamente.

---

## 6. Módulo 2 — Autenticación y seguridad

### Estado

Implementación técnica completada. Falta crear el primer administrador con la utilidad local y realizar la validación manual del acceso desde el navegador.

### Objetivo

Implementar accesos reales y proteger las operaciones municipales.

### Personal municipal

- Inicio de sesión mediante DNI y contraseña.
- Contraseñas protegidas con Argon2id.
- Sesiones administradas por el servidor.
- Cookies `HttpOnly`, `Secure` en producción y `SameSite` apropiado.
- Cierre y vencimiento de sesión.
- Protección de todas las rutas `/admin`.
- Límites de intentos y retraso progresivo.
- Registro de accesos correctos y fallidos.

### Ciudadanía

- Validación estricta de ocho dígitos.
- Protección del identificador mediante HMAC o un mecanismo equivalente.
- Adaptador para integrar posteriormente una fuente autorizada de verificación.
- Controles contra automatización y abuso.
- Ninguna integración con RENIEC sin autorización técnica, legal y contractual.

### Roles iniciales

- Operador.
- Supervisor.
- Administrador.

### Criterios de aceptación

- Un usuario sin sesión no puede acceder al panel.
- Un operador no puede ejecutar acciones exclusivas del administrador.
- Las contraseñas y el DNI no aparecen en registros de aplicación.
- Las sesiones vencidas dejan de autorizar solicitudes.
- Los intentos repetidos quedan limitados y auditados.

---

## 7. Módulo 3 — Registro ciudadano de incidencias

### Objetivo

Permitir que una persona registre una incidencia válida y reciba un código de seguimiento.

### Alcance

- Cargar categorías activas desde la API.
- Implementar el formulario con React Hook Form y Zod.
- Validar categoría, descripción y referencia.
- Validar nuevamente la información en el servidor.
- Generar un código público único y no predecible.
- Registrar fecha, ciudadano, categoría y estado inicial.
- Evitar envíos duplicados accidentales.
- Presentar una pantalla de confirmación clara.

### Criterios de aceptación

- Un formulario inválido no se envía.
- Un reporte válido se almacena con estado `REPORTADO`.
- El código generado no se repite.
- La incidencia aparece posteriormente en el panel municipal.
- Los mensajes de error son comprensibles y accesibles.

---

## 8. Módulo 4 — Mapa y ubicación

### Objetivo

Permitir seleccionar y conservar la ubicación exacta de la incidencia.

### Alcance

- Integrar MapLibre GL JS.
- Colocar y desplazar un marcador.
- Buscar calles y referencias geográficas.
- Solicitar la ubicación del dispositivo solamente con autorización.
- Permitir confirmar o corregir manualmente el punto.
- Guardar coordenadas mediante PostGIS.
- Determinar el sector correspondiente cuando exista un límite geográfico.
- Mostrar atribuciones cartográficas.
- Incorporar estados de carga, error y funcionamiento sin geocodificador.

### Criterios de aceptación

- No se envía un reporte sin una ubicación válida.
- Las coordenadas almacenadas pueden mostrarse nuevamente en el mapa.
- Rechazar la geolocalización no impide seleccionar manualmente el punto.
- Un fallo del proveedor no elimina la información ya ingresada.

---

## 9. Módulo 5 — Fotografías y evidencias

### Objetivo

Conservar evidencia visual de forma segura y eficiente.

### Alcance

- Selección desde archivos o cámara del teléfono.
- Vista previa y eliminación antes del envío.
- Validación del tipo real, tamaño y dimensiones.
- Eliminación de metadatos EXIF cuando corresponda.
- Compresión y generación de miniaturas.
- Nombres de objeto aleatorios y no predecibles.
- Adaptador de almacenamiento local para desarrollo.
- Adaptador compatible con S3 para producción, sin depender de Docker.
- Autorización para acceder a evidencias no públicas.

### Criterios de aceptación

- Archivos no permitidos son rechazados.
- La fotografía no se almacena como binario en PostgreSQL.
- La base de datos conserva metadatos, hash y referencia del objeto.
- Eliminar una incidencia aplica la política definida para sus evidencias.
- Las imágenes se visualizan correctamente desde móvil y computadora.

---

## 10. Módulo 6 — Seguimiento ciudadano

### Objetivo

Permitir consultar el avance de una incidencia sin exponer información ajena.

### Alcance

- Consulta mediante código de seguimiento.
- Asociación con el acceso ciudadano correspondiente.
- Estado actual y fecha de última actualización.
- Línea de tiempo del historial público.
- Observaciones que puedan comunicarse al ciudadano.
- Evidencia de solución cuando exista.
- Solicitud de reapertura cuando el problema continúe.

### Criterios de aceptación

- Un ciudadano no puede consultar reportes de otra persona por enumeración.
- Los cambios municipales aparecen en el seguimiento.
- La información interna permanece oculta.
- Los códigos inexistentes producen una respuesta controlada.

---

## 11. Módulo 7 — Gestión municipal de incidencias

### Objetivo

Proporcionar al personal las herramientas necesarias para atender los reportes.

### Alcance

- Listado paginado.
- Búsqueda por código.
- Filtros por estado, categoría, sector, responsable y fecha.
- Vista de detalle.
- Visualización de ubicación y evidencias.
- Asignación de responsables.
- Cambios de estado autorizados.
- Observaciones internas y públicas.
- Historial inalterable de modificaciones.

### Flujo principal de estados

```text
REPORTADO → VERIFICADO → EN PROCESO → RESUELTO
```

También se contemplarán los estados `RECHAZADO` y `REABIERTO`. Las transiciones especiales exigirán un motivo.

### Criterios de aceptación

- Cada transición respeta las reglas del flujo.
- Un cambio de estado crea automáticamente un registro histórico.
- La asignación registra responsable, autor y fecha.
- Las operaciones no autorizadas son rechazadas por la API.
- Dos actualizaciones simultáneas no sobrescriben información silenciosamente.

---

## 12. Módulo 8 — Dashboard, indicadores y mapa municipal

### Objetivo

Mostrar información operativa calculada desde registros persistentes.

### Indicadores iniciales

- Total de reportes.
- Reportes pendientes.
- Reportes en proceso.
- Reportes resueltos.
- Tiempo promedio de atención.
- Incidencias por categoría.
- Incidencias por sector.
- Tendencia por fecha.
- Mapa de incidencias.

### Criterios de aceptación

- Los indicadores utilizan la misma fuente que el listado administrativo.
- Los filtros producen resultados consistentes.
- Los datos sintéticos se identifican claramente.
- No se presentan cifras simuladas como información real.
- Las consultas mantienen tiempos de respuesta aceptables con el volumen de prueba.

---

## 13. Módulo 9 — Intervenciones y gestión del conocimiento

### Objetivo

Convertir la atención de incidencias en conocimiento reutilizable para la municipalidad.

### Alcance

- Registrar las acciones realizadas.
- Guardar resultado, responsable y fecha.
- Adjuntar evidencia posterior.
- Crear lecciones aprendidas.
- Estados de borrador, revisión y publicación.
- Relacionar una lección con su intervención e incidencia.
- Buscar soluciones anteriores por categoría, sector o problema.
- Definir responsable y fecha de revisión del conocimiento.

### Criterios de aceptación

- Cada intervención queda vinculada a una incidencia.
- Una lección publicada conserva autoría y trazabilidad.
- El personal puede localizar soluciones aplicadas anteriormente.
- Los borradores no son visibles para usuarios sin permiso.

---

## 14. Módulo 10 — Administración del sistema

### Objetivo

Gestionar usuarios, catálogos y configuraciones institucionales.

### Alcance

- Crear y actualizar trabajadores.
- Activar y desactivar cuentas.
- Asignar roles y permisos.
- Administrar categorías.
- Administrar sectores.
- Consultar eventos de auditoría.
- Configurar módulos opcionales.
- Exigir motivo para cambios sensibles.

### Criterios de aceptación

- Solo un administrador puede modificar permisos y configuración.
- Desactivar una cuenta invalida sus sesiones.
- Los cambios sensibles quedan auditados.
- No se eliminan registros necesarios para mantener la trazabilidad.

---

## 15. Módulo 11 — Predicción opcional

### Objetivo

Incorporar capacidades analíticas sin afectar el funcionamiento principal.

### Modos

- `DISABLED`: no se ejecutan ni muestran funciones predictivas.
- `DESCRIPTIVE`: se muestran históricos e indicadores sin estimar el futuro.
- `PREDICTIVE`: se muestran estimaciones de un modelo evaluado y aprobado.

### Condiciones para el modo predictivo

1. Autorización institucional registrada.
2. Infraestructura disponible.
3. Datos suficientes y con calidad evaluada.
4. Modelo versionado, evaluado y aprobado.
5. Activación por un administrador autorizado.

### Reglas

- El sistema comienza en modo `DISABLED`.
- Ocultar la pantalla en la web no sustituye el bloqueo en la API.
- Un fallo del servicio Python no interrumpe los reportes ni el panel.
- Las estimaciones no toman decisiones administrativas automáticamente.
- Cada cambio de modo queda auditado.

### Criterios de aceptación

- En modo desactivado no se carga ningún modelo.
- La API rechaza operaciones predictivas no habilitadas.
- Los demás módulos funcionan aunque Python no esté disponible.
- Las predicciones muestran versión, fecha y calidad del modelo.

---

## 16. Módulo 12 — Calidad, operación y despliegue

### Objetivo

Preparar el sistema para un uso institucional mantenible y recuperable.

### Alcance

- Pruebas unitarias de reglas de negocio.
- Pruebas de integración de la API.
- Pruebas completas con Playwright.
- Comprobaciones automáticas de accesibilidad.
- Pruebas en celular, tableta y computadora.
- Registros estructurados de errores y operaciones.
- Copias de seguridad de PostgreSQL.
- Procedimiento probado de restauración.
- HTTPS mediante Caddy o Nginx.
- Ejecución de Node.js mediante PM2 o servicio equivalente.
- Separación de desarrollo, pruebas y producción.
- Manual técnico, manual administrativo y guía ciudadana.

### Criterios de aceptación

- Los flujos críticos tienen pruebas automáticas.
- El sistema puede instalarse desde cero siguiendo la documentación.
- Una copia de seguridad puede restaurarse en un entorno limpio.
- No existen secretos dentro del repositorio.
- La plataforma funciona sin desplazamiento horizontal en móvil.
- Los principales recorridos se completan usando teclado.

---

## 17. Orden de implementación

| Orden | Módulo | Resultado principal |
|---:|---|---|
| 1 | Base de datos y persistencia | Datos reales y permanentes |
| 2 | Autenticación y seguridad | Accesos y permisos protegidos |
| 3 | Registro ciudadano | Creación real de incidencias |
| 4 | Mapa y ubicación | Georreferenciación persistente |
| 5 | Fotografías y evidencias | Archivos seguros y optimizados |
| 6 | Seguimiento ciudadano | Consulta del avance real |
| 7 | Gestión municipal | Atención completa de reportes |
| 8 | Dashboard e indicadores | Información operativa verificable |
| 9 | Gestión del conocimiento | Intervenciones y lecciones reutilizables |
| 10 | Administración | Usuarios, catálogos y auditoría |
| 11 | Calidad y despliegue | Preparación institucional |
| 12 | Predicción opcional | Analítica autorizada e independiente |

## 18. Definición de módulo terminado

Un módulo solamente se marcará como terminado cuando cumpla todos los puntos aplicables:

- La interfaz consume la API real.
- La API valida entradas y permisos.
- Los datos se conservan correctamente.
- Los errores presentan respuestas controladas.
- Existen pruebas de los casos principales y de rechazo.
- La interfaz fue revisada en escritorio y móvil.
- La navegación mediante teclado es funcional.
- TypeScript y la compilación de producción finalizan sin errores.
- La documentación técnica fue actualizada.
- El cambio se guardó en un commit específico.

## 19. Próximo trabajo

El siguiente trabajo será el **Módulo 1: Base de datos y persistencia**. Se comenzará por la configuración validada de Neon PostgreSQL/PostGIS, la integración de Prisma ORM 7, las entidades principales y una migración reproducible.
