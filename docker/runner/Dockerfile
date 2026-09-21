FROM node:24.13.1-alpine
WORKDIR /app
COPY docker/runner/package.json docker/runner/runner.js ./docker/runner/
COPY docker/shared/protocol.mjs docker/shared/reference.mjs docker/shared/nachos-extensions.mjs ./docker/shared/
COPY fixtures/requirements.json ./fixtures/requirements.json
CMD ["node", "docker/runner/runner.js"]
