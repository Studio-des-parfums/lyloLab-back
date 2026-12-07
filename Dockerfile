# Deux cibles : `dev` (docker compose en local, hot reload) et la dernière,
# la prod, construite par défaut (Railway) : code compilé dans dist/.

FROM node:24 AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci && npm cache clean --force
COPY . .
RUN npx prisma generate

FROM deps AS dev
CMD ["npm", "run", "start:dev"]

FROM deps AS build
RUN npm run build && npm prune --omit=dev

FROM node:24-slim AS prod
WORKDIR /app
ENV NODE_ENV=production
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
# Lues au démarrage (src/migrations/migrations.ts : process.cwd()/migrations).
COPY --from=build /app/migrations ./migrations
CMD ["npm", "run", "start:prod"]
