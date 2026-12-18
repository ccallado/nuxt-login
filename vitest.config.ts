import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url))

// Tests de la lógica del servidor sin arrancar Nuxt: tests/setup.ts simula las funciones
// que Nitro importa automáticamente (createError, getUserSession, db…).
export default defineConfig({
  resolve: {
    alias: [
      { find: /^#server\/db\/schema$/, replacement: path('./server/db/schema.ts') },
      { find: /^#server\//, replacement: path('./server/') },
      { find: /^#shared\//, replacement: path('./shared/') }
    ]
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts']
  }
})
