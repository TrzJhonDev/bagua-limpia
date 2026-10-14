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

## Administrador inicial

Ejecuta desde PowerShell:

```powershell
.\infrastructure\scripts\create-admin.ps1
```

El script solicita DNI, nombre y contraseña. La contraseña no se muestra, no se escribe en archivos y las variables temporales se eliminan al finalizar. La contraseña debe tener entre 12 y 128 caracteres.

## Restablecer la contraseña del personal

Si una persona autorizada olvida su contraseña, ejecuta desde PowerShell:

```powershell
.\infrastructure\scripts\reset-worker-password.ps1
```

El comando solicita dos veces la contraseña nueva, actualiza únicamente la cuenta que corresponde al DNI y cierra sus sesiones anteriores. La operación queda registrada en la auditoría sin almacenar el DNI ni la contraseña en texto visible.

## Endpoints

- `POST /api/auth/citizen/session`: acceso ciudadano limitado.
- `POST /api/auth/worker/session`: inicio de sesión del personal.
- `GET /api/auth/session`: consulta de la sesión actual.
- `POST /api/auth/logout`: revocación y eliminación de la cookie.
- `GET /api/admin/access`: requiere personal autenticado.
- `GET /api/admin/configuration/access`: requiere rol administrador.

## Acceso ciudadano

El acceso mediante DNI permite asociar reportes y consultarlos, pero se registra como identidad no verificada. La integración con una fuente oficial debe implementarse mediante un adaptador separado y solo después de contar con autorización técnica, legal y contractual.

## Protección contra abuso

Los intentos se almacenan mediante identificadores e IP protegidos con HMAC. El servidor aplica una ventana temporal, límite de intentos y retraso progresivo. No se registran DNI, contraseñas ni tokens de sesión en texto visible.
