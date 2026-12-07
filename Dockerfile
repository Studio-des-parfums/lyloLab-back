# Image de développement local du backend.
FROM node:24
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci && npm cache clean --force
COPY . .
RUN npx prisma generate
CMD ["npm", "run", "start:dev"]
