# M-Tool: operations

For IT: how M-Tool is built up, how to install and configure it, how to update it, and how to back up and restore its data.

## Contents

- [Components](#components)
- [Requirements](#requirements)
- [Configuration](#configuration)
- [Installation on OpenShift](#installation-on-openshift)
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
| Database | PostgreSQL 18 (CloudNativePG) | 5432 | All data except the media files. |
| Media volume | Persistent volume | | The files researchers upload (images, audio, video), mounted in the API at `MEDIA_DIR`. |

Both web apps call the API under `/api` on their own host. The router or ingress therefore sends `/api` to the API service and everything else to the web app:

```
admin host:        /api  to mtool-api:3000      /  to mtool-admin:8080
participant host:  /api  to mtool-api:3000      /  to mtool-participant:8080
```

Admin and API must share a host: the login cookie is `SameSite=Strict` with path `/api`, so login does not work when the API is on another host. The participant app can have a host of its own, as on acc and prd, or share the admin host only if it is served from its own path; the simplest setup is two hosts.

All images run as a non-root user with an arbitrary UID in group 0, as OpenShift requires. The web images are based on `nginxinc/nginx-unprivileged`.

## Requirements

- An OpenShift project per environment on the UU OpenShift: `geo-acc-mtool` (acc) and `geo-prd-mtool` (prd).
- The CloudNativePG operator of the UU OpenShift, which runs PostgreSQL 18, the version the tests use. One database, owned by the user M-Tool connects with; the migrations create all tables.
- A persistent volume for the media, `ReadWriteOnce` is enough. The manifests ask for 10 GiB. A video is typically 10 to 100 MB; the upload limit is `MAX_FILE_SIZE_MB` (100 MB by default).
- An SMTP server for the account emails (verification and password reset).
- HTTPS for both hosts, terminated at the router or ingress.

## Configuration

The API is configured with environment variables. The web apps need no configuration, except the optional `GA_MEASUREMENT_ID` below. The variables are checked at start; the API does not start with an invalid value and says which one in its log.

| Variable | Required | Default | Meaning |
|---|---|---|---|
| `DATABASE_URL` | yes | | `postgres://<user>:<password>@<host>:5432/<database>`. On OpenShift the manifests take it from the secret `mtool-db-app` that the operator creates. |
| `APP_BASE_URL` | yes in production | `http://localhost:5173` | The https URL of the admin host. Used in the links of account emails. |
| `PARTICIPANT_BASE_URL` | yes in production | `http://localhost:5174` | The https URL of the participant host. Used in the study links researchers hand out. |
| `MEDIA_DIR` | | `media` | Directory of the uploaded files. Set to the mount path of the media volume (`/data/media` in the manifests). |
| `MAX_FILE_SIZE_MB` | | `100` | Largest file a researcher can upload. The router or ingress must accept uploads of this size too. |
| `SMTP_URL` | yes in production | | `smtp://user:password@host:587` or `smtps://user:password@host:465`. Without it, emails are not sent but written to the API log. |
| `MAIL_FROM` | | `M-Tool <m-tool@uu.nl>` | Sender of the account emails. Must be an address the SMTP server may send from. Its address is shown on the pages that say an email was sent. |
| `COOKIE_SECURE` | yes in production | `false` | `true` when served over HTTPS, so the login cookie is only sent over HTTPS. The base manifest sets it. |
| `PORT` | | `3000` | Port the API listens on. |
| `HOST` | | `0.0.0.0` | Address the API listens on. |
| `LOG_LEVEL` | | `info` | `fatal`, `error`, `warn`, `info`, `debug`, `trace` or `silent`. |
| `DEV_MAILBOX` | never in production | `false` | Shows all sent emails on `/api/dev/mails`, for the automated tests. |

`apps/api/.env.example` holds the same variables for a local installation.

The web images (`mtool-admin` and `mtool-participant`) have one optional variable:

| Variable | Required | Default | Meaning |
|---|---|---|---|
| `GA_MEASUREMENT_ID` | | | Google Analytics measurement ID of a web data stream, `G-XXXXXXXXXX`. Set it on both web containers to track page views of the researcher site and the participant app; a restart is enough, no new image. Empty, the sites load nothing from Google. Page changes within the site are counted by the data stream's enhanced measurement, "Page changes based on browser history events", which is on by default. |

## Installation on OpenShift

The manifests are in `deploy/openshift/`:

- `base/`: the API deployment (with the migrations as init container, see [Updates](#updates-and-database-migrations)), the admin and participant deployments, their services, the media volume claim `mtool-media`, the PostgreSQL cluster `mtool-db` (`postgres.yaml`) and the Routes.
- `overlays/acc/` and `overlays/prd/`: one per OpenShift project. Each sets the namespace, the route hosts under the cluster's wildcard domain `*.apps.cl01.cp.its.uu.nl`, the image tag, and the ImageStreams that roll out a new image. prd also has a database standby.
- `overlays/prd/m-tool-org/`: `app.m-tool.org` (admin) and `study.m-tool.org` (participants) through the UU load balancer.
- `overlays/prd/backup/`: the backups of prd, not enabled yet (see [Backup and restore](#backup-and-restore)).

| Environment | Project | Admin host | Participant host | Image tag |
|---|---|---|---|---|
| acc | `geo-acc-mtool` | `mtool-admin-acc.apps.cl01.cp.its.uu.nl` | `mtool-acc.apps.cl01.cp.its.uu.nl` | `:main` |
| prd | `geo-prd-mtool` | `mtool-admin.apps.cl01.cp.its.uu.nl`, `app.m-tool.org` | `mtool.apps.cl01.cp.its.uu.nl`, `study.m-tool.org` | `:prd` |

### 1. Images

CI builds the images on every push to `main` and pushes them to `ghcr.io/utrechtuniversity/mtool-api`, `mtool-admin` and `mtool-participant`, tagged with the commit SHA, and `main` once all three exist. Publishing a GitHub release tags the images of its commit with the release tag and `prd`, without rebuilding them. To build them yourself, from the repository root:

```bash
docker build -f deploy/api.Dockerfile -t mtool-api .
docker build -f deploy/web.Dockerfile --build-arg APP=admin -t mtool-admin .
docker build -f deploy/web.Dockerfile --build-arg APP=participant -t mtool-participant .
```

### 2. Database

The CloudNativePG operator creates the cluster `mtool-db` from `deploy/openshift/base/postgres.yaml` when the manifests are applied: PostgreSQL 18, the database `mtool`, its owner `mtool`, and the secret `mtool-db-app` whose `uri` the API uses as `DATABASE_URL`. Nothing needs to be created by hand.

### 3. Secrets

Log in with "Copy login command" in the console, choose the project, and create the pull secret for GHCR and the secret `mtool-api` with the rest of the configuration:

```bash
oc project geo-<env>-mtool   # env: acc or prd
oc create secret docker-registry ghcr --docker-server=ghcr.io \
  --docker-username=<github-user> --docker-password=<PAT with read:packages>
oc create secret generic mtool-api \
  --from-literal=APP_BASE_URL='https://<admin host>' \
  --from-literal=PARTICIPANT_BASE_URL='https://<participant host>' \
  --from-literal=SMTP_URL='smtp://<user>:<password>@<smtp host>:587' \
  --from-literal=MAIL_FROM='M-Tool <noreply@<domain>>'
```

On prd, `APP_BASE_URL` and `PARTICIPANT_BASE_URL` are `https://app.m-tool.org` and `https://study.m-tool.org`.

### 4. Apply

Once, and after every change of the manifests:

```bash
oc apply -k deploy/openshift/overlays/<env>
oc apply -k deploy/openshift/overlays/prd/m-tool-org   # prd only
```

prd's pods only start once the first release has created the `prd` tag. For `m-tool.org`, both hosts are a CNAME to `vpx-cl01.cp.its.uu.nl`.

Do not set `runAsUser` or `fsGroup`: OpenShift assigns them and the images work with any UID.

A Route times out after 30 seconds by default. Large uploads on a slow connection take longer; set `haproxy.router.openshift.io/timeout: 10m` on the `/api` Route of the admin host (`mtool-admin-api`), and allow bodies of at least `MAX_FILE_SIZE_MB` on the load balancer of `app.m-tool.org`.

### 5. Check

- `https://<admin host>/api/health` answers `{"status":"ok","database":"ok"}`.
- `https://<admin host>` shows the welcome page; registering sends an email with a verification link.
- After logging in, upload an image under Media and create a study under Studies. Its study link (the link icon in the Study Overview) opens the study on the participant host.

### Local installation

For development or a test on one machine, see the README in the repository root (`pnpm dev` with PostgreSQL from `compose.dev.yml`).

## Updates and database migrations

An update is a new set of images. The API deployment has an init container `migrate` that runs `node src/db/migrate.ts` from the same image before the API starts. It applies every migration in `apps/api/src/db/migrations/` that the database does not have yet, and records them in the table `drizzle.__drizzle_migrations`. A migration that was applied is never run again, so restarting is safe.

To update:

- acc: merge to `main`. CI pushes the images and moves `:main`; the ImageStream of acc picks it up within about 15 minutes and rolls out.
- prd: [make a backup](#backup-and-restore), then publish a GitHub release (Releases, Draft a new release) with a new tag on a commit of `main` whose CI passed. The release workflow tags its images `:prd`, and prd rolls out the same way. Pre-releases are not promoted.

Follow the rollout with `oc rollout status deployment/mtool-api`. If the migration fails, the init container fails and the old API pod is already gone (the deployment uses `Recreate`, since the media volume can be mounted by one pod only). Look at its log with `oc logs deployment/mtool-api -c migrate`.

Migrations only add to the database, so there is no automatic rollback. To roll back, re-run the Release workflow of an earlier release with the same migrations. After a migration, either fix forward with a new release, or restore the backup made before it and deploy the older release.

The API is down for the few seconds between the old pod stopping and the new one being ready. Participants who are working on a study keep their answers in the browser; the participant app saves them again once the API answers.

## Backup and restore

The data are in two places, and a backup needs both:

- the database: accounts, studies, Practice tasks, media metadata and folders, participant responses;
- the media volume: the uploaded files themselves, in `MEDIA_DIR/<account id>/<file name>`.

Studies refer to media by their path (`/api/files/<account id>/<file name>`), so a database without its files shows missing images and videos, and files without the database are unused.

### Automatic backups (prd)

`deploy/openshift/overlays/prd/backup/` backs up prd to the UU S3 storage (`s3.uu.nl`): the database with the barman plugin of CloudNativePG (the WAL continuously and a base backup every night, kept for 30 days), and the media with a nightly CronJob that copies the volume with rclone. It is not enabled yet; its README says what is needed. To restore from it, create a new cluster that bootstraps from the backup ([`bootstrap.recovery`](https://cloudnative-pg.io/docs/1.27/recovery/)).

### Backup by hand

Run `pg_dump` in the primary database pod, and stream the media out of the API pod:

```bash
primary=$(oc get cluster mtool-db -o jsonpath='{.status.currentPrimary}')
oc exec $primary -c postgres -- pg_dump -d mtool --format=custom > mtool-$(date +%F).dump
oc exec deployment/mtool-api -c api -- tar -C /data/media -cz . > mtool-media-$(date +%F).tgz
```

Make the two copies shortly after each other. Uploads between the two give at worst a file without database record, which is harmless.

### Restore by hand

1. Stop the API, so nothing writes during the restore: `oc scale deployment/mtool-api --replicas=0`.
2. Restore the database over the existing one:

   ```bash
   primary=$(oc get cluster mtool-db -o jsonpath='{.status.currentPrimary}')
   oc exec -i $primary -c postgres -- pg_restore --clean --if-exists --no-owner --role=mtool -d mtool < mtool-<date>.dump
   ```

3. Start the API again: `oc scale deployment/mtool-api --replicas=1`. The init container applies any migrations newer than the backup.
4. Restore the media into the volume:

   ```bash
   oc exec -i deployment/mtool-api -c api -- tar -C /data/media -xz < mtool-media-<date>.tgz
   ```

5. Log in and open a study: its images and videos should show.

`pg_dump` and `pg_restore` were tested on 10 December 2026 with a copy of the test database outside OpenShift: the restored database had all rows and its migration history. The commands above have not been run on the UU OpenShift yet; try them on acc first. The `tar` of the API image (BusyBox) packs and unpacks the media directory as above.

## Monitoring and logs

- Health: `GET /api/health` answers `{"status":"ok","database":"ok"}`, or `"database":"unavailable"` when the API cannot reach the database; the liveness probe uses it, so a database outage doesn't restart the API. `GET /api/ready` answers 503 without the database; the readiness probe uses it.
- Logs: the API logs JSON lines to standard output (`oc logs deployment/mtool-api -c api`). Each request gives a line with method and URL and one with status and response time; errors include the stack trace.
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

Login sessions last 2 hours. Verification links are valid for 24 hours, password reset links for 2 hours.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| The API pod does not start; its log names a variable | An environment variable is missing or invalid; see [Configuration](#configuration). |
| The `migrate` init container fails | The database cannot be reached, or the user may not create tables. Its log has the PostgreSQL error. |
| Logging in shows no error but the researcher stays logged out | Admin and API are on different hosts, or `COOKIE_SECURE=true` without HTTPS. |
| Account emails do not arrive | `SMTP_URL` is empty (the email is then in the API log), or the SMTP server refuses `MAIL_FROM`. |
| Uploads of large files fail | The Route or the load balancer limits the body size or times out; see step 4 of the installation. |
| Images and videos in studies are missing | The media volume is not mounted at `MEDIA_DIR`, or the media were not restored with the database. |
| The study link points to localhost | `PARTICIPANT_BASE_URL` is not set. |
