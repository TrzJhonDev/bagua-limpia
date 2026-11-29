# Módulo de predicción de acumulación

Apoyo a la decisión de supervisión: estima qué zonas de Bagua tienen más probabilidad de acumular residuos la semana siguiente. **No asigna ni ordena trabajo por sí solo.** Está desactivado por defecto (`PREDICTION_SYSTEM_ENABLED=false`).

> **Todo lo entrenado hoy usa datos sintéticos.** Un modelo entrenado con datos generados aprende las reglas del generador, no el comportamiento real de Bagua. Sirve para demostrar que el proceso funciona de punta a punta (datos, entrenamiento, métricas, aprobación, mapa de riesgo). Con incidencias reales acumuladas por el personal, el mismo proceso se reentrena y recién ahí describe a Bagua.

## Qué hay

| Pieza | Dónde |
|---|---|
| Sembrador de datos sintéticos y sectores | `apps/api/src/scripts/seed-prediction-data.ts` (`db:seed:prediccion`) |
| Contexto territorial (OpenStreetMap) y generador | `prediction-context.ts`, `prediction-seed.ts` |
| Entrenador (Python, scikit-learn) | `services/prediction/src/` (`train.py`, `training.py`, `persistence.py`) |
| API (lectura y aprobación) | `apps/api/src/predictions` → `/api/admin/predictions/*` |
| Pantallas | `/admin/prediccion` y `/admin/sectores` (supervisión y administración) |

## Datos y sectores

- **Límite de la ciudad:** un contorno trazado a mano sobre OpenStreetMap siguiendo la mancha urbana de Bagua (`BAGUA_CITY_BOUNDARY` en `prediction-context.ts`). Deja fuera Nuevo Bagua, El Milagro, Tomaque y el campo abierto. No es un límite administrativo.
- **Cuadras:** las calles de OpenStreetMap dividen la ciudad en **378 cuadras** y 11 áreas abiertas (terreno de más de 40 000 m² sin calles trazadas). Los retazos de menos de 900 m² se unen a la cuadra vecina. Cada cuadra se describe por sus calles («Cuadra entre Jr. Lima, Jr. Ica y Av. Bagua»).
- **Zonas:** la predicción se hace sobre **92 zonas** de cuadras vecinas (unas 4 cada una), nombradas con su número y sus calles principales («Zona 38 · Av. Héroes del Cenepa / Jr. Amazonas»). En la base siguen guardadas en la tabla `sectors`; el contorno y las cuadras van en `sectors.boundary_geojson` (propiedad `blocks`). Se marcan como sintéticas (`sectors.is_synthetic`).
- **Cómo se generan:** `services/prediction/tools/build_blocks.py` (requiere `shapely`; no usa la base) escribe `apps/api/src/scripts/bagua-blocks.data.ts`, que se versiona. Calles consultadas el 28 de noviembre de 2026. Si se regenera, hay que ejecutar `--limpiar`, volver a sembrar y reentrenar.
- **Ubicación de cada incidencia:** la API calcula en qué cuadra cae su punto. Las que no se guardaron con zona (registradas por una persona) se asignan a la zona que contiene su punto al mostrarlas; el entrenamiento solo usa las sintéticas.
- **Puntos de interés:** mercado, hospitales, terminal terrestre y colegios, tomados de OpenStreetMap (© colaboradores de OpenStreetMap, licencia ODbL; consulta del 21 de noviembre de 2026). Solo se usan los que caen dentro del límite de la ciudad y se guardan en `sectors.boundary_geojson` (`poiCounts` y `pois`). La atribución se muestra en las pantallas.
- **Incidencias sintéticas:** `BL-PRED-000001…`, con `is_synthetic = true`, 24 meses de historial y recorrido de estados. Cada punto cae junto a una calle, dentro de una cuadra. Reglas declaradas del generador: más reportes en zonas con mercado/hospital/terminal (sobre todo en las cuadras cercanas) y en zonas con más cuadras, lunes más cargado y domingo más tranquilo, temporada de lluvias (diciembre–abril), semanas con feriado y reincidencias casi siempre en la misma cuadra.
- **Lluvia:** no hay serie pública cargada; la estacionalidad se modela como época del año. Los feriados son los nacionales de fecha fija.

```powershell
pnpm --filter @bagua-limpia/api db:seed:prediccion -- --cantidad 5000         # crea zonas e incidencias (semilla 2026)
pnpm --filter @bagua-limpia/api db:seed:prediccion -- --agregar --cantidad 100 # suma más incidencias sin borrar las existentes
pnpm --filter @bagua-limpia/api db:seed:prediccion -- --agregar --cantidad 40 --dias 10 --resueltas  # recientes y ya resueltas
pnpm --filter @bagua-limpia/api db:seed:prediccion -- --limpiar                # borra incidencias, predicciones, versiones y zonas sintéticas
```

Solo corre contra la base de desarrollo verificada (`bagua_limpia_dev`), igual que `db:seed:synthetic`. No usa ninguna sesión ni credencial: escribe directo en la base. Por defecto son 5.000 incidencias para 92 zonas (unas 54 por zona); con menos, muchas zonas quedan sin historial y las métricas salen inestables.

## Entrenar

Requiere Python 3.12 y el entorno virtual de `services/prediction` (no está en `pnpm dev`):

```powershell
cd services/prediction
py -m venv .venv
.venv/Scripts/python -m pip install -e ".[dev]"
cd ../..
$env:PYTHONIOENCODING = "utf-8"
services/prediction/.venv/Scripts/python services/prediction/src/train.py --probar   # solo muestra métricas
services/prediction/.venv/Scripts/python services/prediction/src/train.py            # guarda una versión pendiente
```

- Lee `DIRECT_URL` (o `DATABASE_URL`) del `.env` de la raíz y **solo** funciona con la base `bagua_limpia_dev`; solo usa incidencias y sectores sintéticos y excluye las rechazadas.
- **Objetivo:** «al menos una incidencia en la zona durante la semana siguiente», con una fila por zona y semana completa (lunes a domingo, hora de Lima).
- **Variables:** incidencias de la semana, de las últimas 4 y 12 semanas, época del año, semana con feriado y puntos de interés de la zona.
- **Evaluación:** partición **cronológica** 70/15/15 por semanas (nunca se mezcla futuro con pasado). Se comparan regresión logística y Random Forest; se elige por **PR-AUC en validación**; el umbral de decisión maximiza F1 en validación; las métricas se informan en el tramo de prueba, junto con la línea base (tasa de positivos). Las probabilidades no se balancean artificialmente para que se lean como probabilidades.
- **Random Forest:** la profundidad y el tamaño mínimo de hoja se eligen probando 16 combinaciones con la PR-AUC de **validación** (nunca la de prueba). Además se entrena un bosque **sin límite de profundidad** solo como referencia (no participa en la elección) para mostrar qué es el sobreajuste.
- **Métricas por tramo** (entrenamiento, validación y prueba): exactitud, exactitud base (responder siempre lo más frecuente), exactitud balanceada, precisión, recall, F1, PR-AUC, ROC-AUC, Brier y matriz de confusión; en Random Forest también la exactitud OOB (optimista, solo orientativa).
- **¿Aprende?** Diagnóstico por la brecha de PR-AUC entre entrenamiento y validación: *subajuste* (rinde poco incluso en entrenamiento: PR-AUC menor a la línea base + 0,15), *sobreajuste alto* (brecha mayor a 0,25), *moderado* (mayor a 0,10) o *ajuste adecuado*. La **curva de aprendizaje** repite el entrenamiento con más y más historial y grafica la PR-AUC de entrenamiento y de validación; la **calibración** compara la probabilidad estimada con la frecuencia observada.
- **Contra la memorización:** la profundidad del Random Forest y la regularización (C) de la regresión logística se eligen con la validación, prefiriendo el modelo más simple en caso de empate. Además se comprueba con dos pruebas externas: **hacia adelante en el tiempo** (entrena con el pasado y prueba con las semanas siguientes, 5 veces) y **en zonas que nunca vio** (validación cruzada por zonas). Ambas se resumen en lenguaje sencillo en «¿Qué tan confiable es?».
- **Exactitud engaña:** con cerca de un tercio de semanas-zona con incidencia, responder siempre «no» ya acierta alrededor de dos de cada tres veces. Por eso se informa siempre junto a la exactitud base y se decide con PR-AUC, recall y F1.
- **Niveles:** ALTO = 50 % o más; MEDIO = sobre el umbral del modelo; BAJO = por debajo.
- **Factores asociados:** muestran qué variables empujan el riesgo de cada sector; son asociación, no causa.
- El entrenamiento **no corre en Vercel** (scikit-learn es frágil en funciones sin servidor). Se entrena en un equipo y los resultados se guardan en `model_versions` y `predictions`; la API solo los lee.

## Lectura sencilla en el panel

`/admin/prediccion` abre con una frase («el sector con más probabilidad de acumular residuos es…»), las tres tarjetas de los sectores a vigilar con sus motivos en frases cortas, el mapa y el historial. La confiabilidad se explica «de cada 10» y las métricas técnicas (curva de aprendizaje, calibración, comparación de modelos, versiones) quedan plegadas en «Detalles técnicos». El dashboard principal (`/admin`) muestra un resumen de los tres sectores más probables a supervisión y administración.

## Reentrenar y comprobar

- **Reentrenar:** volver a ejecutar `train.py` con el historial acumulado. No es aprendizaje en línea. Cada ejecución crea una **versión nueva pendiente**; la anterior se conserva y puedes compararlas en «Versiones del modelo».
- **Comprobación real:** el ranking de `/admin/prediccion` muestra, para cada sector, cuántas incidencias ya ocurrieron en la semana predicha («Hasta ahora» y, al cerrar la semana, «Ocurrió»). Si con las semanas los sectores de riesgo alto acumulan más que los de riesgo bajo, el modelo está sirviendo.

## Aprobación humana

Cada entrenamiento crea una versión **pendiente** (`active = false`). Solo un **administrador** puede activarla en `/admin/prediccion` («Aprobar y activar»): queda registrado quién y cuándo (`approved_by`, `approved_at`) y un evento de auditoría `PREDICTION_MODEL_APPROVED`. Supervisión puede ver todo, pero no aprobar. Las versiones anteriores se conservan y se pueden consultar.

## Activarlo

**Desde el panel (recomendado):** un administrador entra a **Configuración → Predicción de incidencias**, elige el modo (desactivado, descriptivo o predictivo), confirma la autorización institucional y escribe el motivo. El cambio se guarda en `system_features` y queda en la auditoría (`FEATURE_MODE_CHANGED`). Sin la autorización institucional el módulo sigue desactivado. No hace falta reiniciar ni redeplegar.

**Por variables de entorno (valor por defecto):** si nadie ha guardado una decisión en el panel, rigen `PREDICTION_SYSTEM_ENABLED` y `PREDICTION_MODE` de la API. Cuando existe una decisión guardada, esta manda sobre las variables.

- `descriptive` muestra solo lo ocurrido, sin probabilidades; `predictive` muestra el riesgo estimado.
- Con el módulo desactivado, `/admin/prediccion` explica cómo activarlo y el resto del sistema funciona igual.
- Producción institucional requiere aprobación formal.

## Pendiente

- Notificaciones (campana con alertas de riesgo alto y resumen semanal).
- Reentrenamiento programado (GitHub Actions) y comparación de lo predicho contra lo ocurrido.
- Datos reales: sectores administrativos oficiales y una serie de lluvia pública.
