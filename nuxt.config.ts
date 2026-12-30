// https://nuxt.com/docs/api/configuration/nuxt-config
import { navigationIconBundleNames } from './shared/utils/navigation-icons'

export default defineNuxtConfig({
  modules: ['@nuxt/eslint', '@nuxt/ui', 'nuxt-auth-utils', '@nuxthub/core', 'nuxt-nodemailer'],
  devtools: {
    enabled: true
  },

  css: ['~/assets/css/main.css'],

  runtimeConfig: {
    session: {
      name: process.env.NUXT_SESSION_NAME || 'nuxt-session',
      password: process.env.NUXT_SESSION_PASSWORD || 'change-me-in-production-min-32-chars'
    },
    nodemailer: {
      host: '',
      port: 587,
      auth: {
        user: '',
        pass: ''
      }
    },

    secretJwtKey: '',

    public: {
      baseApi: '',
      appUrl: process.env.APP_URL ?? '',
      intervaloTiempoSesiones: parseInt(process.env.NUXT_PUBLIC_INTERVALO_TIEMPO_SESIONES ?? '20000', 10),
      intervaloSesionesInactivas: process.env.NUXT_PUBLIC_INTERVALO_SESIONES_INACTIVAS ?? '30 minutes'
    }
  },
  routeRules: {
    '/admin/**': { ssr: false }
  },

  compatibilityDate: '2026-05-21',

  nitro: {
    experimental: {
      tasks: true,
      // useEvent() en cualquier parte del servidor: los bloqueos leen de ella la ventana que hace la petición.
      asyncContext: true
    }
  },

  hub: {
    db: {
      dialect: 'postgresql',
      // Driver fijo: sin él, NuxtHub usa PGlite si al compilar no hay POSTGRES_URL (build de Docker,
      // que no recibe el .env). Con postgres-js y sin URL, el servidor la lee al arrancar.
      driver: 'postgres-js',
      // connection.url intentionally NOT set: @nuxthub/core would bake the
      // build-time value into @nuxthub/db/db.mjs as a hardcoded string
      // (localhost:5432 from .env during Docker build). Omitting it makes
      // db.mjs generate `process.env.POSTGRES_URL || ...` which reads the
      // correct runtime value (db:5432) from Docker environment variables.
      applyMigrationsDuringBuild: false // Crucial para evitar el error de build
    }
  },

  vite: {
    optimizeDeps: {
      include: [
        'zod' // Fuerza a Vite a pre-empaquetar Zod desde el inicio
      ]
    }
  },

  eslint: {
    config: {
      stylistic: {
        commaDangle: 'never',
        braceStyle: '1tbs'
      }
    }
  },
  icon: {
    clientBundle: {
      icons: navigationIconBundleNames,
      scan: true
    }
  }
})
