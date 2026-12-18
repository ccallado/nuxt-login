# 04-login: documentación técnica

Aplicación Nuxt 4 con usuarios, sesiones y un modelo de permisos propio basado en **objetos de autorización y actividades**. Los nombres (objeto, ACTVT, roles) están inspirados en las autorizaciones de SAP, pero la aplicación no se conecta con SAP.

Además de la autenticación, incluye:

- un **menú lateral configurable** desde la base de datos;
- un **creador de páginas** que monta pantallas con tablas y formularios sobre cualquier tabla de PostgreSQL;
- un informe de inversiones de clientes.

---

## Puesta en marcha

Requisitos: Node 22, pnpm y PostgreSQL. Para PostgreSQL vale `docker compose up db`.

```bash
pnpm install
cp .env.example .env   # y rellena los valores
pnpm dev               # http://localhost:3000
```

En desarrollo, NuxtHub aplica las migraciones al arrancar. En producción lo hace `server/plugins/migrations.ts`, que después carga los datos iniciales con la tarea `seed`.

| Comando | Qué hace |
| --- | --- |
| `pnpm dev` | Servidor de desarrollo |
| `pnpm build` / `pnpm preview` | Compilar y probar la versión de producción |
| `pnpm lint` | ESLint |
| `pnpm typecheck` | Comprobación de tipos (`nuxt typecheck`) |
| `pnpm test` | Tests (Vitest), ver [Tests](#tests) |
| `pnpm drizzle:studio` | Explorador de la base de datos |

CI (`.github/workflows/ci.yml`) ejecuta lint, typecheck y tests en cada push.

### Variables de entorno (`.env`)

| Variable | Uso |
| --- | --- |
| `POSTGRES_URL` | Conexión de la aplicación a PostgreSQL. NuxtHub la lee en tiempo de ejecución |
| `DATABASE_URL` | Conexión para `drizzle-kit` y la tarea de seed |
| `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Credenciales del contenedor de `docker-compose.yml`. `DB_PASSWORD` es obligatoria |
| `NUXT_SESSION_PASSWORD` | Clave de cifrado de la cookie de sesión (mínimo 32 caracteres) |
| `NUXT_SESSION_NAME` | Nombre de la cookie de sesión |
| `NUXT_SECRET_JWT_KEY` | Firma de los enlaces de verificación de correo y de recuperación de contraseña |
| `NUXT_PUBLIC_APP_URL` | URL pública de los enlaces de los correos. Si falta, se usa la de la petición. `APP_URL` solo se lee al compilar |
| `NUXT_NODEMAILER_HOST`, `_PORT`, `_AUTH_USER`, `_AUTH_PASS` | Servidor SMTP |
| `NUXT_OAUTH_GITHUB_CLIENT_ID` / `_SECRET`, `NUXT_OAUTH_GOOGLE_CLIENT_ID` / `_SECRET` | Inicio de sesión con GitHub y Google |
| `NUXT_PUBLIC_INTERVALO_TIEMPO_SESIONES` | Cada cuántos ms el cliente comprueba la sesión (por defecto 20000) |
| `NUXT_PUBLIC_INTERVALO_SESIONES_INACTIVAS` | Tiempo tras el que una sesión inactiva se cierra (por defecto `30 minutes`) |

### Docker

```bash
docker compose up -d --build   # PostgreSQL (db) y la aplicación (web) en http://localhost:3001
```

- Los secretos **no van en la imagen**:
  - `.dockerignore` deja fuera el `.env`.
  - `docker-compose.yml` pasa las variables al arrancar el contenedor, con `env_file` y `environment`.
- Nunca pases secretos con `--build-arg`, porque quedan guardados en la imagen.
- `hub.db.driver` está fijado a `postgres-js` en `nuxt.config.ts`. Sin él, al compilar sin `POSTGRES_URL` NuxtHub usaría PGlite.
- Al arrancar, el contenedor aplica las migraciones y carga los datos iniciales (`server/plugins/migrations.ts`).

---

## Tecnologías

- Nuxt 4, Nuxt UI 4 y Tailwind 4.
- Servidor Nitro con `nuxt-auth-utils` (sesión en cookie cifrada) y login con GitHub o Google.
- `@nuxthub/core` con Drizzle ORM y PostgreSQL (driver `postgres.js`).
- Zod para validación, `bcryptjs` para contraseñas y `jsonwebtoken` para los enlaces de correo.
- Vitest y PGlite para los tests.

---

## Estructura

```text
app/
  pages/
    [...slug].vue        Páginas dinámicas creadas con el creador de páginas
    admin/paginas/       Creador de páginas, lista de páginas y de tablas, creador de tablas
    admin/settings/      Menú, roles, objetos de autorización, miembros, sesiones, perfil
    informe.vue          Informe de inversiones de clientes
    login, register, auth/*   Acceso, registro, recuperación de contraseña, verificación de correo
  layouts/dashboard-layout.vue   Menú lateral (filtrado por permisos)
  components/            SubMenuDinamico, BackButton, DynamicTableBlock, PageDataBlockEditor…
  composables/useSAPAuth.ts      checkAuthority() en el cliente
  middleware/authenticated.ts    Protege las rutas según el meta de cada página
server/
  api/user/              Login, registro, perfil, contraseña, verificación de correo
  api/auth/              OAuth, sesiones activas, sync-check, actividad de sesión
  api/admin/             Menú, submenú, "volver atrás", roles, objetos de autorización
  api/pages/             CRUD de páginas dinámicas
  api/db/                Lectura de tablas (query), formularios (save-form), creación de tablas
  middleware/session-verifier.ts  Exige sesión válida en /api (salvo la lista de rutas públicas)
  utils/                 Permisos, acceso a tablas, límite de intentos, tokens, correo
  db/schema.ts           Esquema Drizzle (más las tablas generadas en db/schema/)
  db/migrations/postgresql/  Migraciones SQL
  db/seeds/*.csv         Datos iniciales (la tarea server/tasks/seed.ts los carga por orden)
shared/utils/            Código común a cliente y servidor (form-permissions, sap-schema…)
tests/                   Tests de Vitest
```

---

## Modelo de permisos

### Roles y autorizaciones

Un **rol** (`master_roles`) contiene una lista de autorizaciones:

```json
[{ "object": "CLIENTE", "fields": { "ACTVT": ["01", "02", "03"], "FIELD": ["NORTE"] } }]
```

- `object`: objeto de autorización. Los objetos se definen en `sap_objects_master` y sus campos en `sap_object_fields`.
- `ACTVT`: actividades permitidas. `01` crear, `02` modificar, `03` ver, `04` borrar; `*` las concede todas.
- Otros campos (por ejemplo `FIELD`): filtros organizacionales; `*` admite cualquier valor.

Al iniciar sesión, las autorizaciones de los roles del usuario (`users_to_roles`) se guardan en la sesión cifrada.

Si un administrador cambia los roles, se actualiza `users.auth_updated_at`. El cliente consulta `/api/auth/sync-check` y recarga la sesión cuando esa fecha es posterior al inicio de la sesión.

La misma regla se evalúa en el cliente (`useSAPAuth().checkAuthority`) y en el servidor (`hasAuthority`, en `server/utils/authorization.ts`); las dos usan `matchesAuthority` de `shared/utils/form-permissions.ts`.

El **administrador** es quien tiene el objeto `ADMIN` con actividad `01` (o `*`): `requireAdmin()`.

### Páginas

Cada página puede declarar en su `meta`:

- `obj_req`: objeto de autorización exigido. Si no tiene, la página es pública para usuarios con sesión.
- `act_req`: actividad exigida para abrirla. Por defecto `03`.
- `var_req`: valor exigido en `FIELD`.

El middleware `authenticated` lo comprueba en el cliente. El servidor aplica la misma regla (`canOpenPage`) antes de servir datos de las tablas de la página.

### Menú

Cada elemento de `navigation_menu` puede tener `objReq`, `actReq` (por defecto `03`) y `varReq`:

- Un elemento **sin objeto** lo ve todo el mundo, también sin sesión.
- Con objeto, hace falta sesión y esa autorización (`canSeeMenuItem`, en `server/utils/menu-access.ts`). El filtrado se hace en el servidor y se repite en el cliente.
- Un padre sin URL lleva a su primer hijo autorizado. Un padre sin URL y sin hijos visibles no se muestra.
- El botón **Volver atrás** (`/api/admin/menu-back`) sube por el árbol del menú:
  - Si el padre tiene URL, ese es el destino.
  - Si no la tiene, va al primer hijo autorizado del padre.
  - Si ese destino es la página actual, o el padre no se ve, sube otro nivel.
  - Si se acaba el árbol, vuelve a la página inicial.

### Formularios de las páginas dinámicas

Los botones de un bloque formulario dependen de las actividades del usuario sobre el `obj_req` de la página (`getFormPermissions`):

| ACTVT | Botones |
| --- | --- |
| `*` | Crear, Modificar, Borrar |
| `01` | Crear |
| `02` | Modificar |
| `03` | Ninguno (solo consulta) |
| `04` | Borrar |

El servidor lo vuelve a comprobar en `requireTableAccess(event, tabla, { activity })`. Solo se acepta la escritura si existe una página que cumpla tres condiciones:

- el usuario puede abrirla;
- tiene un **formulario** (`form-fields`) sobre esa tabla;
- el usuario tiene esa actividad en el objeto de la página.

Las tablas del núcleo (`users`, `pages`, `navigation_menu`, `master_roles`, etc.) nunca se escriben desde estos endpoints. El administrador puede leer cualquier otra tabla, pero no escribir en ella sin ese permiso.

---

## Páginas dinámicas

El creador de páginas (`/admin/paginas/page-creator`) guarda en `pages.content` una lista de bloques:

- `text`, `stat-cards`, `code-viewer`, `sap-logs`, `sap-tabs`;
- `dynamic-table`: tabla de datos de una tabla de PostgreSQL;
- `form-fields` y `form-fields-tabs`: formularios.

La página se sirve en su `slug` mediante `app/pages/[...slug].vue`.

- **Lectura:** `GET /api/db/query?table=…` devuelve hasta 100 filas, las claves foráneas y la clave primaria. Con `&meta=1`, solo la estructura.
- **Escritura:** `POST|PUT|DELETE /api/db/save-form?table=…` (`server/api/db/save-form.ts`).
  - El registro se identifica por la **clave primaria real** de la tabla (`id`, `id_cliente`, un uuid…). Modificar y borrar exigen una clave de una sola columna.
  - Los valores viajan como parámetros y PostgreSQL los convierte al tipo de la columna.
  - Los campos que no son columnas se guardan en el JSONB `datos_dinamicos`, si la tabla lo tiene. Al modificar, ese JSONB se sustituye entero.
  - Modificar o borrar un registro que no existe responde 404.
- Cada formulario de la página tiene su propio estado. Al elegir una fila de una tabla, se cargan los formularios que escriben en esa misma tabla; si ninguno lo hace, todos.

### Creación de tablas

Desde **Listar tablas** (`/admin/paginas/db-tables-list`), un administrador puede crear tablas, solo en desarrollo local. La operación hace cuatro cosas:

1. Genera el esquema Drizzle en `server/db/schema/`.
2. Genera la validación Zod en `shared/zod/`.
3. Crea una migración con `nuxt-db generate`.
4. La aplica con `nuxt-db migrate`.

Hay que versionar los archivos generados para que lleguen al siguiente despliegue.

---

## Autenticación y sesiones

- **Login** (`/api/user/login`):
  - Responde el mismo mensaje si el usuario no existe y si la contraseña es incorrecta.
  - Admite 5 fallos por cuenta y 30 intentos por IP cada 15 minutos.
  - Si el correo no está verificado, reenvía el enlace (como máximo 3 veces por hora).
- **Registro** (`/api/user/register`):
  - Responde lo mismo exista o no el correo, para no revelar qué cuentas existen.
  - Crea el usuario y su cuenta en una transacción.
  - Admite 5 registros por hora e IP.
- **Recuperar contraseña:**
  - El enlace caduca a los 15 minutos.
  - Sirve **una sola vez**: lleva una huella de la contraseña actual y deja de valer al cambiarla.
- **Sesiones:**
  - Cada inicio de sesión crea una fila en `user_sessions`.
  - `server/middleware/session-verifier.ts` rechaza peticiones a `/api` con una sesión cerrada o caducada.
  - El plugin `session-activity.client.ts` mantiene viva la sesión mientras hay actividad.
  - El administrador ve y cierra sesiones en `/admin/settings/sesiones`.

El límite de intentos (`server/utils/rate-limit.ts`) se guarda en memoria. Con varias instancias del servidor, cada una lleva su propia cuenta; habría que moverlo a Redis o a la base de datos.

---

## Base de datos

- Esquema: `server/db/schema.ts` y las tablas generadas en `server/db/schema/`.
- Migraciones: `server/db/migrations/postgresql/`.
  - NuxtHub las aplica por nombre de archivo y las registra en `_hub_migrations`.
  - Editar una migración ya aplicada no la vuelve a ejecutar.
  - Las tres primeras son idempotentes (`IF NOT EXISTS`), para bases de datos creadas antes.
- Datos iniciales: `server/db/seeds/NN_tabla.csv`, cargados en orden por la tarea `seed`. Los datos de clientes son ficticios.

---

## Tests

`pnpm test` ejecuta los tests de `tests/` con Vitest:

- Cargan los módulos reales del servidor sin arrancar Nuxt.
- `tests/setup.ts` simula los auto-imports de Nitro (`createError`, `getUserSession`, `db`…).
- `tests/helpers.ts` permite fijar la petición, el usuario y la base de datos de cada test.

| Fichero | Cubre |
| --- | --- |
| `form-permissions.test.ts` | Botones por actividad, filtros `FIELD` |
| `authorization.test.ts` | 401/403, administrador |
| `table-access.test.ts` | Lectura y escritura de tablas, tablas del núcleo |
| `menu.test.ts` | Visibilidad del menú y botón Volver atrás |
| `password-reset-token.test.ts` | Enlace de recuperación de un solo uso |
| `rate-limit.test.ts` | Límite de intentos |
| `save-form.test.ts` | Formularios contra PostgreSQL en memoria (PGlite) |
