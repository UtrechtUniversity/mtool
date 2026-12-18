# Build context: repository root. docker build -f deploy/web.Dockerfile --build-arg APP=admin .
ARG APP

FROM node:24-alpine AS build
ARG APP
RUN corepack enable
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile --filter "@mtool/${APP}..." \
 && pnpm --filter "@mtool/${APP}" build

# nginx-unprivileged listens on 8080 and supports OpenShift's arbitrary UIDs.
FROM nginxinc/nginx-unprivileged:1-alpine
ARG APP
# The image's entrypoint fills in the environment variables and writes /etc/nginx/conf.d/default.conf.
COPY deploy/nginx.conf /etc/nginx/templates/default.conf.template
ENV GA_MEASUREMENT_ID=""
COPY --from=build /app/apps/${APP}/build/client /usr/share/nginx/html
EXPOSE 8080
