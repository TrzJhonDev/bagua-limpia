# Publicar en Vercel (entorno de pruebas)

Se publican **dos proyectos de Vercel desde este mismo repositorio**: la web y la API. Cada push a `main` los vuelve a desplegar, así que los cambios se ven en internet en uno o dos minutos.

> Este es un **entorno de pruebas**: la API corre en modo desarrollo contra la base `bagua_limpia_dev` de Neon, con los textos legales en borrador. No es la puesta en producción (ver «Antes de producción» al final).

## Cómo se conectan

El navegador solo habla con el dominio de la **web**. La web reenvía todo lo que empieza por `/api` a la API (`apps/web/src/app/api/[...path]/route.ts`, variable `API_INTERNAL_URL`, que se lee al ejecutarse). Si falta, la propia web responde «falta la variable API_INTERNAL_URL». Gracias a eso la cookie de sesión es de primera parte y no hay problemas de CORS ni de `SameSite`. Los componentes de servidor de Next usan la misma variable para llamar a la API (`apps/web/src/lib/api-url.ts`).

```
navegador → https://bagua-limpia-web.vercel.app/api/...  →  https://bagua-limpia-api.vercel.app/api/...
```

## Paso a paso (lo haces tú en vercel.com)

1. Entra a vercel.com con tu cuenta de GitHub e importa el repositorio dos veces (**Add New → Project**).
2. **Proyecto de la API:** nombre `bagua-limpia-api`, **Root Directory** `apps/api`. Vercel detecta NestJS. El archivo `apps/api/vercel.json` ya fija el comando de build (`pnpm build`: genera el cliente de Prisma y compila).
3. **Proyecto de la web:** nombre `bagua-limpia-web`, **Root Directory** `apps/web`. Vercel detecta Next.js.
4. Define las variables de entorno de cada proyecto (tabla de abajo) en **Settings → Environment Variables**, para el entorno *Production*. Los valores secretos los copias tú desde tu `.env`; no los pegues en chats ni en commits.
5. Despliega primero la **API**, abre `https://bagua-limpia-api.vercel.app/api/health` y comprueba que responde `{"status":"ok",...,"database":{"status":"available"}}`.
6. Despliega la **web** y entra a su dirección.

Si eliges otros nombres, ajusta las direcciones de las variables `WEB_ORIGIN` y `API_INTERNAL_URL`.

## Variables de entorno

### Proyecto de la API

| Variable | Valor |
| --- | --- |
| `NODE_ENV` | `development` (la API en producción no arranca con textos legales en borrador ni con proveedores de prueba) |
| `DATABASE_ENABLED` | `true` |
| `DATABASE_URL` | la misma dirección **con pooler** de Neon que usas en local |
| `DIRECT_URL` | la dirección **sin pooler** (la necesita `prisma generate` al compilar) |
| `DEVELOPMENT_DATABASE_ALLOW_REMOTE` | `true` |
| `AUTH_HMAC_SECRET` | **el mismo** de tu `.env` local: la base ya guarda los DNI protegidos con ese secreto |
| `WEB_ORIGIN` | `https://bagua-limpia-web.vercel.app` (sin barra final) |
| `AUTH_COOKIE_SECURE` | `true` |
| `INCIDENT_CREATION_MODE` | `verified-citizens` |
| `IDENTITY_VERIFICATION_PROVIDER` | `simulated` (ver «Seguridad») |
| `AUTH_MAX_ATTEMPTS` | `20` (ver «Límite de intentos») |

El resto de variables de `.env.example` tienen valores por defecto adecuados. No definas `INCIDENT_PHOTO_STORAGE`: las funciones de Vercel no guardan archivos, así que las fotografías quedan desactivadas.

### Proyecto de la web

| Variable | Valor |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | `/api` |
| `API_INTERNAL_URL` | `https://bagua-limpia-api.vercel.app` (sin `/api` ni barra final) |

`NEXT_PUBLIC_*` se incorpora al compilar: si la cambias, vuelve a desplegar.

## Seguridad: lo que debes saber antes de compartir el enlace

- **Es público.** Cualquiera con la dirección puede abrir la web y la API. La base es la de desarrollo, pero tiene tus cuentas reales (administrador y ciudadano).
- **Proveedor `simulated` a propósito.** Con `apisperu` cada registro gastaría tu cuota mensual (1000 consultas) y se podrían probar DNI reales de terceros. Con `simulated` el dígito verificador correcto es el último dígito del DNI y no sale ninguna consulta. Tus cuentas reales siguen entrando con su DNI y PIN o contraseña.
- **Protege la web.** En el proyecto de la web, **Settings → Deployment Protection**, activa *Vercel Authentication*. Según tu plan puede proteger solo las vistas previas y no el dominio de producción; revisa qué cubre antes de dar por hecho que está cerrada.
- **La API no debe compartirse.** Su dirección no está protegida y acepta peticiones directas; que no esté enlazada en ninguna parte no la hace privada.
- Mientras sea abierta, no registres datos reales de personas: todo lo que se cree queda marcado como sintético.

## Límite de intentos

Los intentos fallidos se cuentan por DNI y por IP. Detrás de dos saltos de Vercel, la API puede ver la IP de Vercel y no la de la persona, y varias personas compartirían IP. Por eso `AUTH_MAX_ATTEMPTS=20` en pruebas. Si ves bloqueos entre usuarios distintos, súbelo más o ajusta `TRUST_PROXY_HOPS`.

## Limitaciones del entorno

- **Fotografías desactivadas** (sin almacenamiento en disco).
- **Primera petición lenta** tras un rato sin uso: arranque de la función y de la base en Neon.
- Los reportes y el mapa funcionan igual; los tiempos dependen de la región (Neon está en São Paulo; conviene que las funciones de Vercel usen esa región: **Settings → Functions → Region**, `gru1`).

## Si algo falla

- **La API no compila:** copia el registro del despliegue (*Deployments → el que falló → Build Logs*). Los puntos delicados son Prisma 7 en un monorepo y el módulo nativo `argon2`. Si Vercel no encaja con Nest, la alternativa es alojar la API en un servicio de Node continuo (Render, Railway, Fly.io) y dejar solo la web en Vercel: la web ya está preparada, basta con apuntar `API_INTERNAL_URL` a esa dirección.
- **La web carga pero ingresar falla con 502/404:** revisa `API_INTERNAL_URL` y que el despliegue de la API esté en verde.
- **«El origen de la solicitud no está autorizado»:** `WEB_ORIGIN` no coincide exactamente con la dirección de la web.
- **Cambiaste una variable y nada cambia:** hay que volver a desplegar.

## Cómo se actualiza

`main` es la rama de producción de Vercel: cada push a `main` despliega. Las ramas distintas generan vistas previas con su propia dirección. Si no quieres publicar un trabajo a medias, trabaja en una rama y únela a `main` al terminar.

## Antes de producción

Este entorno **no** sustituye la producción. Faltan, como mínimo: revisión legal de los textos, convenio con RENIEC (PIDE), una base de datos distinta de Neon gratuito con respaldos, un dominio propio de la municipalidad y revisar la transferencia de datos personales fuera del país.
