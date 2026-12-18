# Estructura del Proyecto: 04-login (Nuxt 4)

## Resumen General

Este es un proyecto Nuxt para autenticación de usuarios y control de acceso propio, con PostgreSQL gestionado mediante Drizzle ORM. Incluye inicio de sesión con credenciales y proveedores SSO como Google o GitHub. El modelo de permisos toma conceptos de las autorizaciones SAP como referencia de diseño; no se conecta ni se integra con SAP.

---

## 📁 Estructura de Archivos Principal

```
/home/ccalladol/PycharmProjects/04-login/
├── package.json                  # Dependencias (Nuxt 4.5.2, Drizzle, bcrypt, JWT, etc.)
├── pnpm-workspace.yaml           # Configuración del workspace pnpm
├── .nuxt/                        # Configuración Nuxt
│   ├── nuxt.config.ts            # Configuración global de Nuxt
│   └── .nuxt/ui/                 # Componentes UI de Nuxt (toasts, modales, etc.)
├── app/                          # Código frontend (Nuxt 4)
│   ├── components/               # Componentes reutilizables
│   ├── layouts/                  # Layouts (default-layout, navbar-dashboard, etc.)
│   ├── pages/                    # Páginas de la aplicación
│   │   ├── login.vue            # Página de login
│   │   ├── register.vue         # Página de registro
│   │   ├── index.vue            # Página principal
│   │   └── ... (más páginas)
│   ├── composables/              # Composables personalizados
│   │   └── useSAPAuth.ts        # Evaluación del modelo de permisos de la aplicación
│   ├── middleware/               # Middlewares de ruta
│   │   └── authenticated.ts     # Middleware de autenticación
│   ├── utils/                    # Utilidades (actualiza-session, etc.)
│   └── app.config.ts             # Configuración de la app Nuxt
├── server/                       # Backend API (Node.js + Drizzle ORM)
│   ├── api/                      # Endpoints REST
│   │   ├── user/                 # Autenticación y usuarios
│   │   │   ├── login.post.ts    # Login con email/password
│   │   │   └── register.post.ts # Registro
│   │   ├── auth/                # Autenticación SSO (Google, GitHub)
│   │   │   └── sync-check.get.ts # Verificación de sincronización
│   │   └── db/                   # Operaciones CRUD en PostgreSQL
│   │       └── schema.ts         # Definición de tablas (users, accounts, sap_objects, etc.)
│   └── db/                       # Base de datos PostgreSQL
│       └── migrations/           # Migraciones SQL
└── .github/                     # Workflow CI/CD
```

---

## 🔧 Componentes Clave

### 1. **Frontend (Nuxt 4)**
- **`app/pages/login.vue`** – Página de inicio de sesión con formulario Zod validado
- **`app/pages/register.vue`** – Página de registro
- **`app/layouts/default-layout.vue`** – Layout principal con menú lateral
- **`app/components/`** – Componentes reutilizables (UAuthForm, UToast, etc.)
- **`app/middleware/authenticated.ts`** – Middleware que protege rutas privadas, verifica sesiones activas y permisos de la aplicación

### 2. **Backend (Server API)**
- **`server/api/user/login.post.ts`** – Endpoint `/api/user/login` para autenticación por email/password
- **`server/api/auth/sync-check.get.ts`** – Verifica si hay necesidad de refresco de sesiones
- **`server/db/schema.ts`** – Esquema completo de PostgreSQL con:
  - `users` – Tabla de usuarios
  - `account` – Cuentas de proveedores (Google, GitHub, etc.)
  - `sap_objects_master` – Catálogo de objetos de autorización del modelo de permisos (nombres inspirados en SAP)
  - `sap_object_fields` – Campos de esos objetos de autorización
  - `master_roles` – Roles maestros (user, editor, admin)
  - `users_to_roles` – Relación usuario-rol
  - `user_sessions` – Control de sesiones activas
  - `navigation_menu` – Menú con requisitos de autorización de la aplicación (objeto, actividad, variantes)
  - `pages` – Definición de páginas con requisitos de autorización de la aplicación

### 3. **Autorización de la aplicación**
- **`app/composables/useSAPAuth.ts`** – Composable con nombre heredado que evalúa permisos propios de la aplicación usando objetos, actividades y variantes organizacionales; no realiza llamadas a SAP
- **`app/middleware/authenticated.ts`** – Middleware que aplica el control de acceso de la aplicación

### 4. **Gestión de Sesiones**
- **`server/api/db/tables.ts`** – Operaciones CRUD sobre las tablas de PostgreSQL
- **`server/utils/actualiza-session.ts`** – Actualización de sesiones (refresh)

### Creación de tablas

Desde **Listar Tablas**, un administrador puede crear tablas en desarrollo local. La operación genera el esquema Drizzle en `server/db/schema/`, la validación de inserción/lectura en `shared/zod/`, crea una migración con `nuxt-db generate` y la aplica con `nuxt-db migrate`. Los archivos generados deben versionarse para incluir el esquema y la migración en el siguiente despliegue. Esta operación no está disponible en producción.

---

## 🚀 Flujo de Autenticación

1. **Login** → `server/api/user/login.post.ts` valida credenciales (email/password)
2. **Registro** → `server/api/user/register.post.ts` crea un nuevo usuario
3. **Sesión** → Se guarda en `user_sessions` y se crea registro en `users`
4. **Autorización** → `useSAPAuth()` evalúa los permisos propios de la aplicación, siguiendo un modelo inspirado conceptualmente en SAP
5. **Protección de rutas** → `authenticated` middleware asegura que solo usuarios autenticados acceden a páginas protegidas

---

## 📦 Dependencias Principales

| Categoría | Paquete | Versión |
|-----------|---------|---------|
| Framework | `@nuxt/ui` | 4.11.1 |
| ORM | `drizzle-orm` | 0.31.10 |
| Base de datos | `postgres` | 3.4.9 |
| Autenticación | `bcryptjs` | 3.0.3 |
| JWT | `jsonwebtoken` | 9.0.3 |
| Validador | `zod` | 4.6.5 |
| API | `nuxt` | 4.5.2 |

---

## ✅ Conclusión

Este proyecto es una aplicación de **autenticación y control de acceso** construida con **Nuxt 4** y **PostgreSQL**. No tiene integración con SAP; sus conceptos de autorización sirven como referencia para el modelo de permisos de la aplicación. La arquitectura incluye:

- **Frontend**: Nuxt 4 con componentes reutilizables y middleware de protección
- **Backend**: API REST con Drizzle ORM para operaciones CRUD
- **Seguridad**: Autenticación por contraseña y proveedores SSO (Google, GitHub), junto con autorización propia basada en metadatos
- **Gestión de sesiones**: Control de sesiones activas y refresco automático

El proyecto está listo para desarrollo y despliegue, con una estructura clara separando frontend y backend, y con todas las tablas de la base de datos definidas en el esquema Drizzle.
