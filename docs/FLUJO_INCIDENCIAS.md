# Flujo de una incidencia

Este documento describe quién hace qué en cada etapa. En el detalle de cada incidencia, la tarjeta **«Siguiente paso»** muestra esta misma guía según el estado y el rol de quien la mira.

## Etapas

| # | Quién | Acción | Estado resultante |
|---|---|---|---|
| 1 | Ciudadano, o personal por teléfono, ventanilla o campo | Registra la incidencia | Reportada |
| 2 | Supervisor o administrador | Confirma que es real, o la rechaza con motivo interno | Verificada / Rechazada |
| 3 | Supervisor o administrador | Asigna un responsable (panel «Responsable») | Verificada |
| 4 | Responsable (o supervisión) | Pulsa **«Iniciar atención»** al empezar el trabajo | En proceso |
| 5 | Responsable | Registra la atención: qué hizo y el resultado. «Atendida por completo» significa «terminé» | En proceso, **por confirmar** |
| 6 | Supervisor o administrador | Revisa en **«Por confirmar»** y **confirma** (cierra) o **devuelve** con una observación | Resuelta / En proceso |

Si se devuelve, la observación aparece en «Mis incidencias» del responsable y en la tarjeta «Siguiente paso». La atención anterior deja de contar: el responsable debe registrar una nueva.

## Dónde mira cada rol

- **Operario:** «Mis incidencias» (lo asignado, con avisos de «Devuelta» o «Esperando confirmación») y «Registrar incidencia».
- **Supervisor y administrador:** el Dashboard muestra cuántos trabajos hay por confirmar; «Por confirmar» los lista, los más antiguos primero.
- **Ciudadano:** su seguimiento muestra los mensajes públicos: inicio de la atención y cierre.

## Reglas que aplica la API

- No se puede iniciar la atención sin responsable. Un operario solo puede iniciar lo que tiene asignado.
- Solo se registran atenciones con la incidencia En proceso, y un operario solo en lo que tiene asignado.
- Resuelta exige una atención «Atendida por completo» registrada después de la última reapertura o devolución.
- Rechazada exige un motivo interno de al menos 10 caracteres.
- Quien hace el trabajo no lo da por terminado: el cierre siempre lo confirma supervisión.
