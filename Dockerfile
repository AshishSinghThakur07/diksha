# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS assemble
RUN --mount=type=secret,id=npm_ca --mount=type=tmpfs,target=/root/.npm \
    --mount=type=tmpfs,target=/build \
    --mount=type=bind,source=client,target=/source/client \
    --mount=type=bind,source=server,target=/source/server \
    if [ -r /run/secrets/npm_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/npm_ca; fi; \
    mkdir -p /build/client /release/client /release/server \
    && cp -a /source/client/. /build/client/ \
    && cd /build/client && npm ci --no-audit --no-fund && npm run build \
    && cp -a dist /release/client/ \
    && cp -a /source/server/package*.json /source/server/src /source/server/scripts /source/server/migrations /release/server/ \
    && cd /release/server && npm ci --omit=dev --no-audit --no-fund

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production PORT=5000 DIKSHA_SERVE_CLIENT=true
COPY --from=assemble --chown=node:node /release /app
WORKDIR /app/server
USER node
EXPOSE 5000
HEALTHCHECK --interval=15s --timeout=4s --start-period=15s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||5000)+'/api/ready').then(r=>{if(!r.ok)process.exitCode=1}).catch(()=>{process.exitCode=1})"
CMD ["node", "src/server.js"]
