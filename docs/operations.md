# M-Tool: operations

For IT: how M-Tool is built up, how to install and configure it, how to update it, and how to back up and restore its data.

## Contents

- [Components](#components)
- [Requirements](#requirements)
- [Configuration](#configuration)
- [Installation on Kubernetes or OpenShift](#installation-on-kubernetes-or-openshift)
- [Updates and database migrations](#updates-and-database-migrations)
- [Backup and restore](#backup-and-restore)
- [Monitoring and logs](#monitoring-and-logs)
- [Accounts](#accounts)
- [Troubleshooting](#troubleshooting)

## Components

M-Tool consists of three container images and a PostgreSQL database.

| Component | Image | Port | What it does |
|---|---|---|---|
| API | `mtool-api` (`deploy/api.Dockerfile`) | 3000 | Node.js 24 server (Fastify). Accounts, media, studies, participant responses, CSV and screenshot export. Runs the database migrations. |
| Admin | `mtool-admin` (`deploy/web.Dockerfile`, `APP=admin`) | 8080 | The researcher site: a static web app served by nginx. |
| Participant app | `mtool-participant` (`deploy/web.Dockerfile`, `APP=participant`) | 8080 | The site participants open through the study link, and the offline version for tablets at `/offline`. Static, served by nginx. |
| Database | PostgreSQL 17 | 5432 | All data except the media files. |
| Media volume | Persistent volume | | The files researchers upload (images, audio, video), mounted in the API at `MEDIA_DIR`. |

Both web apps call the API under `/api` on their own host. The router or ingress therefore sends `/api` to the API service and everything else to the web app:

```
admin host:        /api  to mtool-api:3000      /  to mtool-admin:8080
participant host:  /api  to mtool-api:3000      /  to mtool-participant:8080
```

Admin and API must share a host: the login cookie is `SameSite=Strict` with path `/api`, so login does not work when the API is on another host. The participant app can have a host of its own, as on the acceptance environment, or share the admin host only if it is served from its own path; the simplest setup is two hosts.

All images run as a non-root user with an arbitrary UID in group 0, as OpenShift requires. The web images are based on `nginxinc/nginx-unprivileged`.

## Requirements

- A Kubernetes or OpenShift cluster (or any container platform; the images make no assumptions about it).
- PostgreSQL 17, the version the tests and the acceptance environment use. One database, owned by the user M-Tool connects with; the migrations create all tables.
- A persistent volume for the media, `ReadWriteOnce` is enough. The acceptance environment uses 10 GiB. A video is typically 10 to 100 MB; the upload limit is `MAX_FILE_SIZE_MB` (100 MB by default).
- An SMTP server for the account emails (verification and password reset).
- HTTPS for both hosts, terminated at the router or ingress.

## Configuration

The API is configured with environment variables. The web apps need no configuration. The variables are checked at start; the API does not start with an invalid value and says which one in its log.

| Variable | Required | Default | Meaning |
|---|---|---|---|
| `DATABASE_URL` | yes | | `postgres://<user>:<password>@<host>:5432/<database>` |
| `APP_BASE_URL` | yes in production | `http://localhost:5173` | The https URL of the admin host. Used in the links of account emails. |
| `PARTICIPANT_BASE_URL` | yes in production | `http://localhost:5174` | The https URL of the participant host. Used in the study links researchers hand out. |
| `MEDIA_DIR` | | `media` | Directory of the uploaded files. Set to the mount path of the media volume (`/data/media` in the manifests). |
| `MAX_FILE_SIZE_MB` | | `100` | Largest file a researcher can upload. The router or ingress must accept uploads of this size too. |
| `SMTP_URL` | yes in production | | `smtp://user:password@host:587` or `smtps://user:password@host:465`. Without it, emails are not sent but written to the API log. |
| `MAIL_FROM` | | `M-Tool <no-reply@m-tool.org>` | Sender of the account emails. Must be an address the SMTP server may send from. |
| `COOKIE_SECURE` | yes in production | `false` | `true` when served over HTTPS, so the login cookie is only sent over HTTPS. The base manifest sets it. |
| `PORT` | | `3000` | Port the API listens on. |
| `HOST` | | `0.0.0.0` | Address the API listens on. |
| `LOG_LEVEL` | | `info` | `fatal`, `error`, `warn`, `info`, `debug`, `trace` or `silent`. |
| `DEV_MAILBOX` | never in production | `false` | Shows all sent emails on `/api/dev/mails`, for the automated tests. |

`apps/api/.env.example` holds the same variables for a local installation.

## Installation on Kubernetes or OpenShift

The manifests are in `deploy/k8s/`:

- `base/`: the platform-neutral part. The API deployment (with the migrations as init container, see [Updates](#updates-and-database-migrations)), the admin and participant deployments, their services, and the media volume claim `mtool-media`.
- `overlays/civo/`: the acceptance environment on Civo. It adds the namespace, a PostgreSQL StatefulSet, the ingress with Let's Encrypt certificates, and the image names on GitHub Container Registry. Use it as an example for an own overlay.

### 1. Images

CI builds the images on every push to `main` and pushes them to `ghcr.io/dljcollette/mtool-api`, `mtool-admin` and `mtool-participant`, tagged `main` and with the commit SHA. To build them yourself, from the repository root:

```bash
docker build -f deploy/api.Dockerfile -t mtool-api .
docker build -f deploy/web.Dockerfile --build-arg APP=admin -t mtool-admin .
docker build -f deploy/web.Dockerfile --build-arg APP=participant -t mtool-participant .
```

Push them to the registry the cluster pulls from. In production, deploy a fixed tag (the commit SHA), not `main`.

### 2. Database

Create an empty database and a user that owns it, for example:

```sql
CREATE USER mtool WITH PASSWORD '<password>';
CREATE DATABASE mtool OWNER mtool;
```

Without a database service from IT, `deploy/k8s/overlays/civo/postgres.yaml` runs PostgreSQL in the cluster as a StatefulSet with its own volume.

### 3. Secret

The API reads its configuration from the secret `mtool-api`:

```bash
kubectl -n <namespace> create secret generic mtool-api \
  --from-literal=DATABASE_URL='postgres://mtool:<password>@<db-host>:5432/mtool' \
  --from-literal=APP_BASE_URL='https://<admin host>' \
  --from-literal=PARTICIPANT_BASE_URL='https://<participant host>' \
  --from-literal=SMTP_URL='smtp://<user>:<password>@<smtp host>:587' \
  --from-literal=MAIL_FROM='M-Tool <noreply@<domain>>'
```

On OpenShift, use `oc` instead of `kubectl`; the commands are the same.

### 4. Overlay

Make an overlay next to `overlays/civo/` with a `kustomization.yaml` that:

- includes `../../base`;
- sets the namespace;
- maps the image names `mtool-api`, `mtool-admin` and `mtool-participant` to your registry and tag (`images:`);
- adds the routing of [Components](#components): on OpenShift two Routes per host (path `/api` to `mtool-api`, path `/` to the web app) with edge TLS, elsewhere an Ingress like `overlays/civo/ingress.yaml`;
- adds `imagePullSecrets` if the registry is private.

On OpenShift, do not set `runAsUser` or `fsGroup`: OpenShift assigns them and the images work with any UID. The Civo overlay sets `fsGroup: 1001` only because Civo mounts volumes as root.

On OpenShift, a Route times out after 30 seconds by default. Large uploads on a slow connection take longer; set `haproxy.router.openshift.io/timeout: 10m` on the `/api` Route of the admin host. With an nginx ingress, set `nginx.ingress.kubernetes.io/proxy-body-size` to at least `MAX_FILE_SIZE_MB`.

Apply it:

```bash
kubectl apply -k deploy/k8s/overlays/<name>
```

### 5. Check

- `https://<admin host>/api/health` answers `{"status":"ok","database":"ok"}`.
- `https://<admin host>` shows the welcome page; registering sends an email with a verification link.
- After logging in, upload an image under Media and create a study under Studies. Its study link (the link icon in the Study Overview) opens the study on the participant host.

### Local installation

For development or a test on one machine, see the README in the repository root (`pnpm dev` with PostgreSQL from `compose.dev.yml`).

## Updates and database migrations

An update is a new set of images. The API deployment has an init container `migrate` that runs `node src/db/migrate.ts` from the same image before the API starts. It applies every migration in `apps/api/src/db/migrations/` that the database does not have yet, and records them in the table `drizzle.__drizzle_migrations`. A migration that was applied is never run again, so restarting is safe.

To update:

1. [Make a backup](#backup-and-restore).
2. Set the new image tag in the overlay (`images:` in `kustomization.yaml`), or directly:

   ```bash
   kubectl -n <namespace> set image deployment/mtool-api migrate=<registry>/mtool-api:<tag> api=<registry>/mtool-api:<tag>
   kubectl -n <namespace> set image deployment/mtool-admin admin=<registry>/mtool-admin:<tag>
   kubectl -n <namespace> set image deployment/mtool-participant participant=<registry>/mtool-participant:<tag>
   ```

3. Wait for the rollout: `kubectl -n <namespace> rollout status deployment/mtool-api`. If the migration fails, the init container fails and the old API pod is already gone (the deployment uses `Recreate`, since the media volume can be mounted by one pod only). Look at its log with `kubectl -n <namespace> logs deployment/mtool-api -c migrate`.

Migrations only add to the database, so there is no automatic rollback. To go back to an older version after a migration, restore the backup made in step 1 and deploy the older images.

The API is down for the few seconds between the old pod stopping and the new one being ready. Participants who are working on a study keep their answers in the browser; the participant app saves them again once the API answers.

On the acceptance environment on Civo, CI does steps 2 and 3 after every push to `main`, with the kubeconfig in the repository secret `KUBECONFIG_CIVO`.

## Backup and restore

The data are in two places, and a backup needs both:

- the database: accounts, studies, Practice tasks, media metadata and folders, participant responses;
- the media volume: the uploaded files themselves, in `MEDIA_DIR/<account id>/<file name>`.

Studies refer to media by their path (`/api/files/<account id>/<file name>`), so a database without its files shows missing images and videos, and files without the database are unused.

### Backup

```bash
# Database, in PostgreSQL's custom format
pg_dump --format=custom --file=mtool-$(date +%F).dump "$DATABASE_URL"

# Media, as a tar archive streamed out of the API pod
kubectl -n <namespace> exec deployment/mtool-api -c api -- tar -C /data/media -cz . > mtool-media-$(date +%F).tgz
```

With the PostgreSQL StatefulSet of the Civo overlay, run `pg_dump` in its pod:

```bash
kubectl -n mtool exec mtool-postgres-0 -- pg_dump -U mtool --format=custom mtool_heidelberg > mtool-$(date +%F).dump
```

Make the two copies shortly after each other. Uploads between the two give at worst a file without database record, which is harmless. If IT backs up the database and the volume itself (database service backups and volume snapshots), that covers the same, as long as both are kept for the same moments.

### Restore

1. Stop the API, so nothing writes during the restore: `kubectl -n <namespace> scale deployment/mtool-api --replicas=0`.
2. Restore the database into an empty database. Drop and recreate it, or use a new database and point `DATABASE_URL` to it:

   ```bash
   dropdb  -h <db-host> -U <admin user> mtool
   createdb -h <db-host> -U <admin user> -O mtool mtool
   pg_restore --no-owner --role=mtool -d "$DATABASE_URL" mtool-<date>.dump
   ```

3. Start the API again: `kubectl -n <namespace> scale deployment/mtool-api --replicas=1`. The init container applies any migrations newer than the backup.
4. Restore the media into the volume:

   ```bash
   kubectl -n <namespace> exec -i deployment/mtool-api -c api -- tar -C /data/media -xz < mtool-media-<date>.tgz
   ```

5. Log in and open a study: its images and videos should show.

The `pg_dump` and `pg_restore` steps were tested on 10 December 2026 with a copy of the test database: the restored database had all rows and its migration history. The `tar` of the API image (BusyBox) packs and unpacks the media directory as above.

## Monitoring and logs

- Health: `GET /api/health` answers `{"status":"ok","database":"ok"}`, or `"database":"unavailable"` when the API cannot reach the database. The readiness and liveness probes of the API use it.
- Logs: the API logs JSON lines to standard output (`kubectl logs deployment/mtool-api -c api`). Each request gives a line with method and URL and one with status and response time; errors include the stack trace.
- Without `SMTP_URL`, the account emails appear in the API log with their links, which is a way to help a researcher whose email does not arrive.
- The web apps log nginx access lines.
- Search engines are asked not to index either site (`X-Robots-Tag: noindex, nofollow`).

## Accounts

Researchers register themselves on the admin site with their email address and verify it through the emailed link. There are no administrator accounts or roles: each researcher sees only their own media, studies and Practice tasks. A researcher can delete their own account under Account, Cancel account, which deletes all their data, including their uploaded files.

To remove an account by hand, delete its row; everything that belongs to it is deleted with it:

```sql
DELETE FROM accounts WHERE email = '<email>';
```

Its uploaded files remain in `MEDIA_DIR/<account id>/`; delete that directory as well.

Login sessions last 2 hours. Verification and password reset links are valid for 2 hours.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| The API pod does not start; its log names a variable | An environment variable is missing or invalid; see [Configuration](#configuration). |
| The `migrate` init container fails | The database cannot be reached, or the user may not create tables. Its log has the PostgreSQL error. |
| Logging in shows no error but the researcher stays logged out | Admin and API are on different hosts, or `COOKIE_SECURE=true` without HTTPS. |
| Account emails do not arrive | `SMTP_URL` is empty (the email is then in the API log), or the SMTP server refuses `MAIL_FROM`. |
| Uploads of large files fail | The router or ingress limits the body size or times out; see step 4 of the installation. |
| Images and videos in studies are missing | The media volume is not mounted at `MEDIA_DIR`, or the media were not restored with the database. |
| The study link points to localhost | `PARTICIPANT_BASE_URL` is not set. |
