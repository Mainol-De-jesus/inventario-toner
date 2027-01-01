# Inventario Toner

Aplicación web para administrar inventario de tóner, consumibles, equipos y accesorios. Permite controlar existencias, registrar entradas, salidas y ajustes, y consultar la actividad por usuario, producto, área y periodo.

> El proyecto está en desarrollo. Antes de desplegarlo en producción, configura secretos y servicios propios, revisa las recomendaciones de seguridad de este documento y define una licencia.

## Funcionalidades

- **Productos:** catálogo con SKU, código de barras, marca, categoría, modelo, impresoras compatibles, ubicación y unidad. Incluye búsqueda, filtros y paginación.
- **Control de existencias:** niveles mínimo, máximo y requerido; indicadores de stock agotado, bajo o por encima del máximo, y sugerencias de compra.
- **Movimientos:** entradas, salidas y ajustes manuales o mediante escáner. Los movimientos pueden registrar motivo, área, equipo, quién recibe, proveedor, referencia y notas.
- **Integridad de inventario:** cada movimiento actualiza el stock dentro de una transacción de MongoDB; las salidas no permiten stock negativo. Los movimientos registrados son inmutables; las correcciones se realizan mediante ajustes.
- **Lector y consulta rápida:** búsqueda de productos por código de barras o SKU desde el flujo de registro.
- **Panel:** indicadores, alertas de existencias, actividad reciente y gráficos de movimientos, consumo por categoría, producto, área y método de captura.
- **Catálogos:** administración de marcas y categorías.
- **Usuarios y roles:** gestión de cuentas, roles y permisos granulares, desbloqueo de usuarios y restablecimiento administrativo de contraseñas.
- **Auditoría:** consulta y exportación de eventos de seguridad, cambios y movimientos.
- **Exportaciones:** descarga CSV de movimientos y auditoría.
- **Perfil y acceso:** inicio y cierre de sesión, renovación de sesión, cambio y recuperación de contraseña.

## Tecnologías

### Frontend

- Angular 22 y TypeScript 6
- Angular Router y formularios de Angular
- RxJS
- Chart.js para visualizaciones
- Sass para estilos
- Angular CLI y Prettier

### Backend

- Node.js y TypeScript 5.9
- Express 5
- MongoDB y Mongoose 9
- Zod para validación de datos
- JSON Web Token (`jsonwebtoken`) para tokens de sesión
- `bcrypt` para hashes de contraseñas
- `helmet`, `cors`, `express-rate-limit`, `express-mongo-sanitize` y `hpp` como dependencias relacionadas con seguridad
- `cookie-parser`, `dotenv`, `morgan` y `qs`

El frontend y el backend tienen sus propios `package.json` y archivos de bloqueo de dependencias.

## Seguridad implementada

- Contraseñas almacenadas con bcrypt (coste 12); nunca se devuelven en las respuestas de usuario.
- Tokens de acceso JWT firmados con HS256 y secreto separado del secreto de renovación. La duración predeterminada del acceso es de 15 minutos.
- Token de renovación en cookie `HttpOnly`, `SameSite=Strict` y `Secure` cuando `NODE_ENV=production`; se guarda en la base de datos únicamente su hash. La renovación rota el token y rechaza tokens reutilizados.
- El token de acceso se conserva en memoria en el frontend, no en `localStorage`.
- Roles y permisos verificados por el backend en las rutas protegidas. La interfaz también oculta acciones no permitidas, pero esa presentación no sustituye la autorización del servidor.
- Bloqueo de cuentas tras varios intentos fallidos (cinco por defecto), con eventos de auditoría y controles de desbloqueo. El límite se puede configurar con `MAX_LOGIN_ATTEMPTS`.
- Limitación de solicitudes: 300 peticiones por 15 minutos para `/api` y 20 intentos fallidos por 15 minutos en rutas de autenticación.
- Helmet, CORS limitado al origen configurado y límite de 10 KB para cuerpos JSON.
- Validación estricta de entradas con Zod; sanitización recursiva de operadores y claves peligrosas en cuerpos y parámetros de consulta. El parser de consultas limita profundidad, arreglos y número de parámetros.
- Errores de validación y de aplicación devuelven respuestas controladas; los errores internos se registran en el servidor sin exponer detalles al cliente.
- Recuperación de contraseña con token aleatorio de un solo uso, almacenado como hash y con vencimiento de 15 minutos. La respuesta no revela si el correo está registrado.
- Registro de auditoría para accesos, denegaciones, cambios administrativos, movimientos y exportaciones.
- Operaciones de inventario transaccionales y protección contra solicitudes duplicadas cuando se proporciona un identificador de petición.

### Consideraciones antes de producción

- **El envío de correo para recuperación aún no está implementado.** En desarrollo, el enlace se imprime en la consola; en producción no se envía. Configura un proveedor de correo antes de habilitar ese flujo en producción.
- La aplicación debe servirse mediante HTTPS en producción. `Secure` se activa en la cookie al establecer `NODE_ENV=production`; TLS debe configurarse en el servidor o proxy de despliegue.
- Configura `CLIENT_URL` con el origen exacto del frontend, usa secretos aleatorios y distintos para JWT, y no publiques archivos `.env`, tokens, datos de usuarios ni información real del inventario.
- La creación de movimientos usa transacciones: MongoDB debe estar configurado como un **replica set** (también en desarrollo).
- Los límites de solicitudes usan el almacén en memoria predeterminado de `express-rate-limit`; para una instalación con varias instancias, configura un almacén compartido.
- Las dependencias `hpp` y `express-mongo-sanitize` están declaradas, pero actualmente no se registran como middleware; la sanitización activa es la propia del proyecto.
- La configuración actual no declara licencia de distribución. Agrega una licencia explícita si quieres autorizar la reutilización del código.

## Requisitos

- Node.js 22 LTS recomendado y npm.
- MongoDB configurado como replica set.

## Puesta en marcha local

### 1. Configurar el backend

Desde la carpeta raíz del proyecto:

```powershell
Set-Location backend
Copy-Item .env.example .env
npm ci
```

Edita `backend\.env` con la URI de MongoDB, dos secretos JWT distintos y la URL del frontend. Para generar un secreto aleatorio en Node.js:

```powershell
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

Usa el comando dos veces para generar secretos diferentes. Define también `ADMIN_EMAIL` y `ADMIN_PASSWORD` para crear la cuenta inicial mediante el script de seed; el nombre es opcional (`ADMIN_NAME`). Usa una contraseña fuerte y no la guardes en el repositorio.

Variables requeridas:

| Variable | Descripción |
| --- | --- |
| `MONGO_URI` | URI de conexión de MongoDB, incluyendo la configuración del replica set. |
| `JWT_ACCESS_SECRET` | Secreto aleatorio para firmar tokens de acceso. |
| `JWT_REFRESH_SECRET` | Secreto aleatorio, distinto, para firmar tokens de renovación. |
| `CLIENT_URL` | Origen exacto del frontend permitido por CORS; por ejemplo, `http://localhost:4200`. |

Variables opcionales:

| Variable | Valor predeterminado | Descripción |
| --- | --- | --- |
| `PORT` | `3000` | Puerto de la API. |
| `NODE_ENV` | desarrollo | Usa `production` en producción para activar la cookie segura y el registro de producción. |
| `JWT_ACCESS_EXPIRES` | `15m` | Vigencia del token de acceso. |
| `JWT_REFRESH_EXPIRES` | `7d` | Vigencia del token de renovación. |
| `MAX_LOGIN_ATTEMPTS` | `5` | Intentos fallidos antes del bloqueo de la cuenta. |
| `ADMIN_EMAIL` | — | Correo para la cuenta de administrador inicial; necesario para `npm run seed`. |
| `ADMIN_PASSWORD` | — | Contraseña inicial del administrador; necesaria para `npm run seed`. |
| `ADMIN_NAME` | `Administrador` | Nombre de la cuenta inicial. |

Inicializa los roles y la cuenta de administración, y opcionalmente los catálogos de ejemplo:

```powershell
npm run seed
npm run seed:catalog
```

Inicia la API en modo desarrollo:

```powershell
npm run dev
```

La API queda disponible en `http://localhost:3000`; el endpoint de salud es `http://localhost:3000/api/health`.

### 2. Configurar el frontend

En otra terminal, desde la raíz del proyecto:

```powershell
Set-Location frontend
npm ci
npm start
```

Abre `http://localhost:4200`. El servidor de desarrollo de Angular usa `frontend\proxy.conf.json` para redirigir `/api` al backend local.

## Comandos útiles

| Ubicación | Comando | Descripción |
| --- | --- | --- |
| `backend` | `npm run dev` | API con recarga de desarrollo. |
| `backend` | `npm run build` | Compila TypeScript en `backend\dist`. |
| `backend` | `npm start` | Inicia la compilación existente. |
| `backend` | `npm run seed` | Crea roles base y el administrador inicial. |
| `backend` | `npm run seed:catalog` | Carga marcas y categorías de ejemplo. |
| `backend` | `npm run reset-admin` | Ejecuta el restablecimiento administrativo definido por el proyecto. |
| `frontend` | `npm start` | Servidor local de Angular con proxy de API. |
| `frontend` | `npm run build` | Compila la aplicación web. |
| `frontend` | `npm test` | Ejecuta las pruebas configuradas por Angular. |

## Organización del proyecto

```text
backend/
  src/
    config/       Configuración de entorno, base de datos y permisos
    controllers/  Lógica de autenticación, inventario, usuarios y auditoría
    middlewares/  Autenticación, validación, auditoría y sanitización
    models/       Modelos de MongoDB
    routes/       Rutas de la API
    scripts/      Inicialización de roles, administrador y catálogos
    validators/   Esquemas de validación
frontend/
  src/app/
    core/         Sesión, API, guardas y permisos
    features/     Funcionalidades de la aplicación
    layout/       Estructura y navegación
    shared/       Componentes reutilizables
```

## Publicación en GitHub

El archivo `.gitignore` de la raíz excluye dependencias, compilaciones y archivos de entorno locales. Para publicar este proyecto por primera vez:

1. Instala Git si aún no está disponible.
2. Crea en GitHub un repositorio vacío, sin README, licencia ni `.gitignore` inicial.
3. Desde la raíz del proyecto, verifica que el archivo local de entorno esté excluido y revisa cuidadosamente la lista de archivos:

   ```powershell
   git check-ignore -v backend\.env
   git init
   git add .
   git status --short
   git diff --cached --name-only
   ```

   No continúes si la lista incluye `.env`, credenciales, datos reales o archivos que no quieres compartir.
4. Cuando la lista esté correcta, crea la rama y súbela al repositorio recién creado:

   ```powershell
   git commit -m "docs: prepare project for GitHub"
   git branch -M main
   git remote add origin https://github.com/USUARIO/REPOSITORIO.git
   git push -u origin main
   ```

Sustituye `USUARIO/REPOSITORIO` por la dirección real. Si el repositorio ya existe o contiene commits, revisa su historial y sigue el flujo adecuado antes de subir; no fuerces ni reemplaces ramas. Mantén `backend\.env.example` como plantilla y guarda los valores reales únicamente en `backend\.env`.
