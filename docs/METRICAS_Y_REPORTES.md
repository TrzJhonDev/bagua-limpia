# Métricas y reportes

Pantalla `/admin/reportes` (supervisión y administración). Responde: cuántas incidencias entran, cuánto tardan en atenderse y dónde se acumulan.

## Qué muestra

- **Indicadores:** registradas en el periodo, abiertas hoy, resueltas (y qué porcentaje de las atendibles), rechazadas, reabiertas, tiempo de primera respuesta y tiempo de resolución (mediana y «9 de cada 10»).
- **Incidencias por día** (o por semana si el periodo supera 92 días): registradas y resueltas.
- **Desgloses:** por estado, por antigüedad de lo abierto, por categoría (con su tiempo promedio de resolución), por canal de entrada y por sector.
- **Equipo:** atenciones completadas en el periodo y carga abierta de cada persona.

Filtros: periodo (atajos de 7, 30 y 90 días, este mes, este año, o fechas libres hasta 366 días), categoría y «Incluir datos de prueba».

## Cómo se calcula

- Se analizan las incidencias **registradas dentro del periodo** (por su fecha de registro, en hora de Lima). «Abiertas hoy» y la carga del equipo reflejan el estado actual.
- Los tiempos salen del **historial público** de cambios de estado (cada cambio se guarda dos veces, una interna y otra pública; solo se usa la pública).
  - *Primera respuesta*: del registro a la primera verificación, inicio de atención o rechazo.
  - *Resolución*: del registro al último cierre, solo para incidencias que hoy siguen resueltas (si se reabrió, no cuenta como cierre).
- Un hito solo cuenta si es **posterior** al registro. Los datos sintéticos de carga antiguos marcaban todo en el mismo instante; el reporte los cuenta pero no los usa para tiempos y lo avisa. El script `db:seed:synthetic` ahora genera recorridos de estados con esperas creíbles.
- La tasa de resolución es resueltas ÷ (registradas − rechazadas).
- Sin indicar «datos de prueba», se incluyen fuera de producción y se excluyen en producción.

## Exportar

- **Excel (CSV):** una fila por incidencia (código, registro, estado, categoría, sector, canal, referencia del lugar, horas hasta la primera respuesta y hasta la resolución, si es dato de prueba). Es UTF-8 con BOM, separado por comas; los textos que empiezan por `=`, `+`, `-` o `@` se neutralizan para que Excel no los ejecute como fórmulas. Cada exportación queda en la bitácora (`REPORT_EXPORTED`) con quién la hizo y el periodo.
- **PDF:** botón «Imprimir o guardar PDF»; la hoja de impresión oculta el menú y los filtros.

## API

- `GET /api/admin/reports/summary?from=AAAA-MM-DD&to=AAAA-MM-DD&categoryId=&includeTestData=true|false`
- `GET /api/admin/reports/export.csv` (mismos parámetros)

Ambos exigen sesión de supervisión o administración. Un periodo con más de 50 000 incidencias se rechaza y pide acotarlo. El cálculo está en `apps/api/src/reports/report-metrics.ts` (función pura con pruebas).
