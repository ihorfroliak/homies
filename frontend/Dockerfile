# The public web app or the team app: docker build --build-arg APP=web|admin frontend
# Context is frontend/: both apps share design-system/, and admin uses helpers from web/src.
FROM node:24-slim AS build
ARG APP
WORKDIR /srv/${APP}
COPY ${APP}/package.json ${APP}/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . /srv
# Fixed at build time (NEXT_PUBLIC_* ends up in the browser: public values only).
ARG NEXT_PUBLIC_MAP_STYLE_URL=""
ENV NEXT_PUBLIC_MAP_STYLE_URL=${NEXT_PUBLIC_MAP_STYLE_URL} MEDIA_VIA_EDGE=1 NEXT_TELEMETRY_DISABLED=1
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:24-slim
ARG APP
ARG GIT_SHA
LABEL org.opencontainers.image.revision=${GIT_SHA}
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 MEDIA_VIA_EDGE=1
WORKDIR /srv/app
COPY --from=build /srv/${APP} ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=4s --retries=6 --start-period=15s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "node_modules/next/dist/bin/next", "start", "-H", "0.0.0.0", "-p", "3000"]
