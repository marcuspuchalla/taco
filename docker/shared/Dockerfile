FROM node:24.13.1-alpine
WORKDIR /app
COPY package.json package-lock.json ./
COPY vendor ./vendor
RUN npm ci --omit=dev --ignore-scripts
COPY docker/shared ./docker/shared
USER node
CMD ["node", "docker/shared/server.mjs"]
