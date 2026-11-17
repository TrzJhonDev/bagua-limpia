# Autenticación y seguridad

## Principios

- El DNI no se considera prueba suficiente de identidad ciudadana.
- El DNI se transforma mediante HMAC-SHA-256 antes de persistirse.
- Las contraseñas del personal se protegen con Argon2id.
- El navegador recibe un token de sesión aleatorio; la base guarda solamente su SHA-256.
- Las cookies son `HttpOnly`, `SameSite=Lax` y `Secure` en producción.
- Los errores de acceso del personal no revelan si el DNI existe.

## Variables

```env
AUTH_HMAC_SECRET=valor_aleatorio_de_32_caracteres_o_mas
SESSION_COOKIE_NAME=bagua_session
SESSION_TTL_MINUTES=480
AUTH_MAX_ATTEMPTS=5
AUTH_WINDOW_MINUTES=15
TRUST_PROXY_HOPS=0
```

`AUTH_HMAC_SECRET` debe respaldarse como secreto del entorno. Cambiarlo sin una migración controlada impediría localizar los registros existentes por DNI. `TRUST_PROXY_HOPS` permanece en cero localmente y solo debe ajustarse al número real de proxies confiables del despliegue.

## Cuentas iniciales y de prueba

Ejecuta desde PowerShell (puede repetirse para preparar cuentas con distintos roles):

```powershell
.\infrastructure\scripts\create-admin.ps1
```

El script pide elegir el rol (Administrador, Supervisor u Operario) y luego DNI, nombre y contraseña. Solo funciona contra la base local de desarrollo. La contraseña no se muestra, no se escribe en archivos y las variables temporales se eliminan al finalizar. La contraseña debe tener entre 12 y 128 caracteres.

## Gestión del personal desde el panel

Las cuentas del personal se crean **por invitación**: el administrador nunca define ni conoce la contraseña de nadie.

1. **Invitar** (`/admin/personal`): el administrador escribe el DNI y elige el rol, y pulsa «Consultar DNI». El sistema muestra el **nombre que devuelve el servicio de validación** y el administrador confirma que es la persona correcta. Si el servicio no puede validar (caída, cuota agotada o sin proveedor), puede escribir el nombre a mano; queda registrado como **no validado**. El nombre que envíe el navegador se ignora cuando el servicio sí lo confirma.
2. **Código de activación**: se genera un código de 10 caracteres (sin 0, O, 1, I ni L), de un solo uso, que vence a las 72 horas. Se muestra **una sola vez**; en la base solo se guarda su huella (HMAC). El administrador lo entrega en persona.
3. **Activar** (`/admin/activar`, público): la persona escribe su DNI, el código y una contraseña propia (12 a 128 caracteres; no puede contener su DNI ni ser trivial), y acepta los **compromisos del personal** (documento `staff-terms`, con versión y huella como los de los ciudadanos). La cuenta pasa a activa y se abre la sesión.
4. **Nuevo código** (cuenta que no activó a tiempo, o que olvidó su contraseña): el administrador genera otro; los anteriores quedan anulados y, al activar con el nuevo, se cierran las sesiones previas y se reemplaza la contraseña.

**Por qué esto impide usar el DNI de otra persona:** conocer un DNI (y su dígito verificador, que se calcula con una fórmula pública) no basta. Para activar hace falta el código que la municipalidad entregó en persona. Los errores de activación responden siempre el mismo mensaje (DNI inexistente, código equivocado, vencido, usado o anulado) y se limitan a 5 intentos fallidos en 15 minutos.

Reglas de administración:

- Desactivar una cuenta cierra sus sesiones y anula sus códigos pendientes. Una cuenta con incidencias asignadas no se puede desactivar hasta reasignarlas.
- Una cuenta que nunca se activó no se «reactiva»: necesita su código. Una cuenta desactivada a propósito no recibe códigos hasta reactivarla.
- Nadie puede cambiar su propio rol, desactivarse ni generarse un código a sí mismo.
- Cada invitación, nuevo código, activación y cambio queda en la auditoría sin DNI, código ni contraseña.
- Con apisperu, la consulta del nombre usa una de las 1000 consultas mensuales y envía el DNI a un tercero: en desarrollo usa solo tu propio DNI o datos inventados.

| Rol | Puede |
|---|---|
| Operario | Ver incidencias, registrar incidencias, iniciar la atención y registrar atenciones de lo que tiene asignado. |
| Supervisor | Además asignar responsables, cambiar estados y confirmar o devolver trabajos terminados. |
| Administrador | Además gestionar categorías y personal. |

## Restablecer el PIN ciudadano

Una persona que olvidó su PIN no puede recuperarlo por internet. El procedimiento es presencial:

1. La persona acude a la ventanilla con su **DNI físico**.
2. Un supervisor o administrador abre `/admin/restablecer-pin`, comprueba que el documento corresponde a quien se presentó, escribe el DNI y marca la confirmación. El sistema genera un **código de 10 caracteres** (se muestra una sola vez), con vigencia de **24 horas** y de un solo uso. Solo existe si el DNI ya tiene una cuenta ciudadana; un código nuevo anula el anterior.
3. La persona entra al portal, elige **«¿Olvidaste tu PIN?»**, escribe su DNI, el código y un PIN nuevo (las mismas reglas de `pin-policy.ts`).
4. Al canjearlo se guarda el PIN nuevo (HMAC + Argon2id), se **cierran todas las sesiones** de esa cuenta y la persona queda con una sesión nueva.

Seguridad: en `citizen_pin_resets` solo se guarda la huella HMAC del código (nunca el código); los fallos responden el mismo mensaje y cuentan para el límite de intentos; la emisión (con el nombre de quien la hizo) y el canje quedan en `audit_events` (`CITIZEN_PIN_RESET_ISSUED` y `CITIZEN_PIN_RESET_COMPLETED`) sin DNI ni códigos. Mientras el proveedor solo valide el DNI (apisperu o simulado), la comprobación del documento físico por el personal es la garantía de que quien cambia el PIN es el titular.

## Restablecer la contraseña del personal

La vía normal es que un administrador genere un **nuevo código** en `/admin/personal`. Si no queda ningún administrador que pueda hacerlo (recuperación de emergencia, solo base local), ejecuta desde PowerShell:

```powershell
.\infrastructure\scripts\reset-worker-password.ps1
```

El comando solicita dos veces la contraseña nueva, actualiza únicamente la cuenta que corresponde al DNI y cierra sus sesiones anteriores. La operación queda registrada en la auditoría sin almacenar el DNI ni la contraseña en texto visible.

## Endpoints

- `POST /api/auth/citizen/register`: crea la cuenta ciudadana (valida el DNI, PIN y aceptación de términos) y abre sesión.
- `POST /api/auth/citizen/session`: ingreso ciudadano con DNI + PIN.
- `GET /api/legal/citizen`: términos de uso y aviso de privacidad vigentes (público).
- `GET /api/citizen/legal` y `POST /api/citizen/legal/accept`: estado y aceptación de los documentos vigentes (requieren sesión ciudadana).
- `POST /api/auth/worker/session`: inicio de sesión del personal.
- `POST /api/auth/worker/activate`: activación de la cuenta con el código de invitación (público, un solo uso).
- `GET /api/legal/staff`: compromisos del personal vigentes (público).
- `/api/admin/workers` (solo administradores): `GET` lista, `POST lookup` vista previa del nombre de un DNI, `POST` invita, `PATCH :id` cambia rol o estado, `POST :id/invitation` genera un código nuevo.
- `GET /api/auth/session`: consulta de la sesión actual.
- `POST /api/auth/logout`: revocación y eliminación de la cookie.
- `GET /api/admin/access`: requiere personal autenticado.
- `GET /api/admin/configuration/access`: requiere rol administrador.

## Validación del DNI ciudadano

El ciudadano valida su DNI al crear su cuenta (y, en el caso poco común de una cuenta sin validar, en `/ciudadano/identidad`) con su número y el dígito verificador impreso junto a él. El dígito verificador se calcula a partir del número con una fórmula pública: **no es un secreto**, así que sirve para detectar errores de tipeo, no para probar quién es el titular.

La pantalla distingue dos niveles según el proveedor: **«DNI validado»** (apisperu y simulador: el DNI existe y los datos coinciden, pero no se acredita al titular) e **«Identidad verificada»** (reservado para RENIEC con prueba real de propiedad). Solo puede verificar el DNI con el que inició sesión, y se bloquea tras 5 intentos fallidos en 15 minutos.

| `IDENTITY_VERIFICATION_PROVIDER` | Uso |
|---|---|
| `disabled` (predeterminado) | Sin verificación disponible. |
| `apisperu` | Solo desarrollo. Consulta de DNI de [apisperu.com](https://apisperu.com) (servicio de terceros, plan gratuito de 1000 consultas al mes): `GET {APISPERU_BASE_URL}/api/v1/dni/{dni}` con el token en la cabecera `Authorization: Bearer`. Compara el dígito escrito con `codVerifica` (número) o `codVerificaLetra` (letra): la persona puede tener impreso cualquiera de los dos. No guarda ni registra nombres, DNI ni token; un DNI inexistente (HTTP 200 con `success: false` y «No se encontraron resultados.») cuenta como «no coincide»; las respuestas con forma inesperada, otros `success: false` o los errores del servicio se tratan como «no disponible», no como datos incorrectos. Cada consulta se cuenta (`IDENTITY_PROVIDER_QUERY`) y se detiene al agotar `APISPERU_MONTHLY_QUOTA`. Prohibido con `NODE_ENV=production`: es un tercero sin garantía de validez oficial. |
| `simulated` | Solo desarrollo. No consulta ninguna fuente externa: el dígito correcto es el último dígito del DNI y `99999999` simula una caída. Prohibido con `NODE_ENV=production`. |
| `reniec-pide` | Espacio reservado para la integración oficial con RENIEC mediante la PIDE. Requiere convenio institucional; hoy responde 503. |

**Regla de desarrollo con apisperu:** probar solo con tu propio DNI o datos inventados. Consultar el DNI de otras personas envía sus datos a un tercero (Ley 29733). Para comprobar cómo responde tu cuenta sin ver valores: `pnpm --filter @bagua-limpia/api auth:probe-apisperu` (muestra el estado HTTP y los nombres de los campos, nunca sus valores).

Solo se guarda la fecha de verificación y el nombre del proveedor (`citizens.identity_verified_at`, `identity_verification_provider`), nunca nombres ni otros datos personales devueltos por el proveedor.

## Cuenta ciudadana: registro y acceso con PIN

**Una cuenta solo existe si antes se validó el DNI.** Ya no se crean cuentas con solo escribir 8 dígitos.

1. **Crear cuenta** (`/` → «Crear cuenta»): DNI + dígito verificador + PIN de 6 números (dos veces) + aceptar por separado los términos de uso y el aviso de privacidad (casillas sin marcar, textos desplegables). El servidor valida el PIN y los documentos *antes* de gastar una consulta al proveedor, valida el DNI y recién entonces crea la cuenta y abre sesión.
2. **Ingresar**: DNI + PIN. El mensaje de error es siempre «DNI o PIN incorrectos.», exista o no la cuenta, y la verificación tarda lo mismo.
3. **Términos actualizados**: si cambia la versión de un documento, la persona no puede registrar incidencias hasta aceptarlo en `/ciudadano/terminos`.

**El PIN** nunca se guarda en claro: se mezcla con el DNI y un secreto del servidor (HMAC con `AUTH_HMAC_SECRET`) y luego se protege con Argon2id. Como solo tiene un millón de combinaciones, esa mezcla impide adivinarlo por fuerza bruta con una base de datos filtrada. Se rechazan los PIN repetidos (`111111`), consecutivos (`123456`), con patrón (`121212`), los más comunes y los que sean parte del DNI.

**Límite de intentos:** solo cuentan los intentos *fallidos* (5 en 15 minutos por DNI o por IP, `AUTH_MAX_ATTEMPTS` y `AUTH_WINDOW_MINUTES`). Entrar bien no bloquea a nadie.

**Documentos legales** (`apps/api/src/legal`): cada documento tiene una versión y una huella SHA-256 de su texto exacto. Al aceptar se guarda en `legal_acceptances` qué versión y qué huella aceptó cada persona, de modo que se pueda demostrar qué texto aceptó. Los textos actuales son **borradores**: la API **no arranca en producción** mientras algún documento tenga `draft: true`; la asesoría legal de la municipalidad debe revisarlos, completar los datos entre corchetes y publicarlos con una versión nueva.

**Límites que debes conocer**

- Con `apisperu` o `simulated` el nivel es «DNI validado»: quien conozca un DNI y su dígito verificador y llegue primero puede crear esa cuenta. El PIN protege los reportes *después*, pero no acredita al titular; eso requiere RENIEC.
- El PIN olvidado solo se restablece **en ventanilla** (ver «Restablecer el PIN ciudadano»). No hay recuperación por correo ni SMS: la persona debe acudir con su DNI físico.
- Las cuentas anteriores sin PIN no pueden ingresar. Al crear la cuenta con ese DNI la reclaman (validando el DNI de nuevo), y se cierran sus sesiones anteriores.
- En producción el acceso ciudadano permanece desactivado (503) salvo con `IDENTITY_VERIFICATION_PROVIDER=reniec-pide`. La integración con una fuente oficial debe implementarse mediante un adaptador separado y solo después de contar con autorización técnica, legal y contractual.

## Protección contra abuso

Los intentos se almacenan mediante identificadores e IP protegidos con HMAC. El servidor aplica una ventana temporal, límite de intentos y retraso progresivo. No se registran DNI, contraseñas ni tokens de sesión en texto visible.
