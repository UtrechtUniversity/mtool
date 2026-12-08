# Build context: repository root. docker build -f deploy/api.Dockerfile .
FROM node:24-alpine AS deps
RUN corepack enable
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY packages/schemas/package.json packages/schemas/
COPY packages/export/package.json packages/export/
COPY packages/mapping/package.json packages/mapping/
RUN pnpm install --frozen-lockfile --prod --filter @mtool/api...

FROM node:24-alpine
ENV NODE_ENV=production PORT=3000
# The serif font of the "+" and "-" on the arrows in the screenshots.
RUN apk add --no-cache font-liberation
WORKDIR /app
COPY --from=deps /app ./
COPY packages/schemas/src packages/schemas/src
COPY packages/export/src packages/export/src
COPY packages/mapping/src packages/mapping/src
# Default icons and buttons of the participant app, drawn in the screenshots.
COPY apps/participant/public/participant/images apps/participant/public/participant/images
COPY apps/participant/public/participant/buttons apps/participant/public/participant/buttons
COPY apps/api/src apps/api/src
# OpenShift runs containers with an arbitrary UID in group 0.
RUN chgrp -R 0 /app && chmod -R g=u /app
USER 1001
WORKDIR /app/apps/api
EXPOSE 3000
CMD ["node", "src/server.ts"]
