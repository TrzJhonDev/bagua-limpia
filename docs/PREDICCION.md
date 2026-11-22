# Módulo de predicción de acumulación

Apoyo a la decisión de supervisión: estima qué sectores de Bagua tienen más probabilidad de acumular residuos la semana siguiente. **No asigna ni ordena trabajo por sí solo.** Está desactivado por defecto (`PREDICTION_SYSTEM_ENABLED=false`).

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
- **Sectores:** OpenStreetMap no publica límites de barrios de Bagua, así que se usa una **cuadrícula de análisis** (5 filas A–E × 6 columnas) **recortada a ese límite**: 21 sectores con la forma real de la ciudad (A2–A5, B1–B5, C1–C6, D3–D6, E5 y E6). Si una celda tiene muy poco territorio dentro del límite (entre 1 % y 20 %), se une a su vecina de la misma fila (A6 a A5, B6 a B5, D2 a D3) para que ninguna parte de la ciudad quede sin sector. Se marcan como sintéticos (`sectors.is_synthetic`). El contorno de cada sector se guarda como polígono en `sectors.boundary_geojson`.
- **Puntos de interés:** mercado, hospitales, terminal terrestre y colegios, tomados de OpenStreetMap (© colaboradores de OpenStreetMap, licencia ODbL; consulta del 21 de noviembre de 2026). Solo se usan los que caen dentro del límite de la ciudad: el mercado queda en B4, el Hospital de Apoyo en C4, el Hospital I Héroes del Cenepa en B3 y el terminal en D5. Se guardan en `sectors.boundary_geojson` (propiedades `poiCounts` y `pois`). La atribución se muestra en las pantallas.
- **Incidencias sintéticas:** `BL-PRED-000001…`, con `is_synthetic = true`, 24 meses de historial y recorrido de estados. Cada punto cae dentro del contorno de su sector, es decir, dentro de la ciudad. Reglas declaradas del generador: más reportes en sectores con mercado/hospital/terminal (y más en los sectores más grandes), lunes más cargado y domingo más tranquilo, temporada de lluvias (diciembre–abril), semanas con feriado y reincidencias cerca de una incidencia anterior.
- **Lluvia:** no hay serie pública cargada; la estacionalidad se modela como época del año. Los feriados son los nacionales de fecha fija.

```powershell
pnpm --filter @bagua-limpia/api db:seed:prediccion -- --cantidad 1200         # crea sectores e incidencias (semilla 2026)
pnpm --filter @bagua-limpia/api db:seed:prediccion -- --agregar --cantidad 100 # suma más incidencias sin borrar las existentes
pnpm --filter @bagua-limpia/api db:seed:prediccion -- --agregar --cantidad 40 --dias 10 --resueltas  # recientes y ya resueltas
pnpm --filter @bagua-limpia/api db:seed:prediccion -- --limpiar                # borra incidencias, predicciones, versiones y sectores sintéticos
```

Solo corre contra la base de desarrollo verificada (`bagua_limpia_dev`), igual que `db:seed:synthetic`. No usa ninguna sesión ni credencial: escribe directo en la base. Por defecto son 1.200 incidencias para 21 sectores (unas 57 por sector); con menos, las métricas salen más inestables, y para una demo aún más estable puedes usar más (`--cantidad 2000`). Si cambias el límite o la cuadrícula, ejecuta `--limpiar`, vuelve a sembrar y reentrena.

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
- **Objetivo:** «al menos una incidencia en el sector durante la semana siguiente», con una fila por sector y semana completa (lunes a domingo, hora de Lima).
- **Variables:** incidencias de la semana, de las últimas 4 y 12 semanas, época del año, semana con feriado y puntos de interés del sector.
- **Evaluación:** partición **cronológica** 70/15/15 por semanas (nunca se mezcla futuro con pasado). Se comparan regresión logística y Random Forest; se elige por **PR-AUC en validación**; el umbral de decisión maximiza F1 en validación; las métricas se informan en el tramo de prueba, junto con la línea base (tasa de positivos). Las probabilidades no se balancean artificialmente para que se lean como probabilidades.
- **Random Forest:** la profundidad y el tamaño mínimo de hoja se eligen probando 16 combinaciones con la PR-AUC de **validación** (nunca la de prueba). Además se entrena un bosque **sin límite de profundidad** solo como referencia (no participa en la elección) para mostrar qué es el sobreajuste.
- **Métricas por tramo** (entrenamiento, validación y prueba): exactitud, exactitud base (responder siempre lo más frecuente), exactitud balanceada, precisión, recall, F1, PR-AUC, ROC-AUC, Brier y matriz de confusión; en Random Forest también la exactitud OOB (optimista, solo orientativa).
- **¿Aprende?** Diagnóstico por la brecha de PR-AUC entre entrenamiento y validación: *subajuste* (rinde poco incluso en entrenamiento: PR-AUC menor a la línea base + 0,15), *sobreajuste alto* (brecha mayor a 0,25), *moderado* (mayor a 0,10) o *ajuste adecuado*. La **curva de aprendizaje** repite el entrenamiento con más y más historial y grafica la PR-AUC de entrenamiento y de validación; la **calibración** compara la probabilidad estimada con la frecuencia observada.
- **Contra la memorización:** la profundidad del Random Forest y la regularización (C) de la regresión logística se eligen con la validación, prefiriendo el modelo más simple en caso de empate. Además se comprueba con dos pruebas externas: **hacia adelante en el tiempo** (entrena con el pasado y prueba con las semanas siguientes, 5 veces) y **en sectores que nunca vio** (validación cruzada por sectores). Ambas se resumen en lenguaje sencillo en «¿Qué tan confiable es?».
- **Exactitud engaña:** con unos 32 % de semanas con incidencia (datos actuales), responder siempre «no» ya acierta ~64 %. Por eso se informa siempre junto a la exactitud base y se decide con PR-AUC, recall y F1.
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
