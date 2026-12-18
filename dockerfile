# Etapa 1: Construcción con pnpm
FROM node:22-alpine AS builder
WORKDIR /app

# Activamos pnpm
RUN corepack enable pnpm

# Copiamos los archivos de dependencias y el lockfile exacto
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

# Copiamos el código fuente y compilamos Nuxt
COPY . .
RUN pnpm run build
# Corregir @nuxthub/db/db.mjs: @nuxthub/core hardcodea la URL de construcción
# (localhost:5432 desde .env) en lugar de leerla del entorno en tiempo de ejecución.
# Reemplazamos la URL hardcodeada por una expresión que lee variables de entorno
# en tiempo de ejecución (db:5432 en Docker).
RUN sed -i 's/const url = .*/const url = process.env.POSTGRES_URL || process.env.POSTGRESQL_URL || process.env.DATABASE_URL/' /app/node_modules/@nuxthub/db/db.mjs 2>/dev/null || true
RUN sed -i 's/const url = .*/const url = process.env.POSTGRES_URL || process.env.POSTGRESQL_URL || process.env.DATABASE_URL/' /app/.output/server/node_modules/@nuxthub/db/db.mjs 2>/dev/null || true

# Etapa 2: Producción
FROM node:22-alpine
WORKDIR /app

# Copiamos únicamente la compilación final
COPY --from=builder /app/.output ./.output
# Añade esta línea (cambia "drizzle" por la ruta exacta de tus migraciones si tiene otro nombre)
COPY --from=builder /app/server/db/migrations/postgresql ./server/db/migrations/postgresql
COPY --from=builder /app/server/db/seeds ./server/db/seeds

# POSTGRES_URL y el resto de secretos llegan al arrancar el contenedor (docker-compose),
# no se guardan en la imagen.
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3001

EXPOSE 3001

CMD ["node", ".output/server/index.mjs"]
