# Talentz app image. Used by docker-compose.yml; no third-party accounts needed.

# 1. Install dependencies.
FROM public.ecr.aws/docker/library/node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# 2. Source plus all dependencies. The compose "migrate" service runs
#    database migrations (and the optional seed) from this stage.
FROM deps AS tools
ENV NEXT_TELEMETRY_DISABLED=1
COPY . .

# 3. Production build.
FROM tools AS builder
RUN npm run build

# 4. Small runtime image with only the standalone server.
FROM public.ecr.aws/docker/library/node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
RUN addgroup -S talentz && adduser -S talentz -G talentz
COPY --from=builder /app/public ./public
COPY --from=builder --chown=talentz:talentz /app/.next/standalone ./
COPY --from=builder --chown=talentz:talentz /app/.next/static ./.next/static
USER talentz
EXPOSE 3000
CMD ["node", "server.js"]
