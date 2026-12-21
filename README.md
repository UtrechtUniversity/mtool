# mtool

## Rebuild (TypeScript)

The rebuild lives in a pnpm monorepo and rebuilds the functionality of the Heidelberg version. The previous versions, including the Clojure version, are kept locally for reference in `legacy/`, which is not in git. The original version is [m-tool-research/mtool-web](https://github.com/m-tool-research/mtool-web). The deployed Heidelberg version is not its latest commit but [`b5c7551`](https://github.com/m-tool-research/mtool-web/commit/b5c7551bf721306202322dd857918582dd40bb43) (March 2023), 96 commits before `main`; the rebuild follows the deployed version.

```
apps/admin         React Router (framework mode, ssr: false) — admin interface
apps/participant   React Router (framework mode, ssr: false) — participant app
apps/api           Fastify + Drizzle (PostgreSQL)
packages/schemas   Shared Zod schemas and types
packages/mapping   Canvas logic
packages/export    CSV export and screenshots
packages/ui        Shared components
e2e/               Playwright
deploy/            Dockerfiles (OpenShift, non-root) and manifests
```

Documentation for IT, the research team and developers is in [`docs/`](docs/README.md).

Requirements: Node 24 (`.nvmrc`), pnpm (`corepack enable`), Docker.

```bash
pnpm install
docker compose -f compose.dev.yml up -d   # PostgreSQL on :5432
cp apps/api/.env.example apps/api/.env
pnpm db:migrate
pnpm dev                                  # api :3000, admin :5173, participant :5174
```

Without `SMTP_URL`, emails (verification, password reset) are only logged by the API; the link is in the log. The participant link is `<PARTICIPANT_BASE_URL>/studies/<study-id>`; every time the link is opened, a new participant starts. Uploaded media go into `MEDIA_DIR` and are served publicly at `/api/files/`.

| Command | |
|---|---|
| `pnpm lint` / `pnpm typecheck` | ESLint / TypeScript |
| `pnpm test` | Unit tests (Vitest); API database tests only run when `DATABASE_URL` is set |
| `pnpm build && pnpm e2e` | E2E tests against the production builds (desktop browsers, tablets and the screenshot comparison); needs a migrated database |
| `pnpm e2e --project=visual --update-snapshots` | Update the macOS screenshot baselines after an intended change in appearance; the Linux baselines come from the `playwright-report-<shard>` artifacts of a failed CI run |
| `pnpm db:generate` | Generate an SQL migration after changing `apps/api/src/db/schema.ts`; CI fails when one is missing |

Images (the build context is the repo root):

```bash
docker build -f deploy/api.Dockerfile -t mtool-api .
docker build -f deploy/web.Dockerfile --build-arg APP=admin -t mtool-admin .
docker build -f deploy/web.Dockerfile --build-arg APP=participant -t mtool-participant .
```

The API listens on 3000, the frontends (nginx-unprivileged) on 8080. All images run with an arbitrary UID in group 0, as OpenShift requires.

### OpenShift

`deploy/openshift/base/` contains the manifests for the UU OpenShift: API with migrations as an initContainer, admin, participant, media volume and Routes. Admin and participant run on separate hosts, both with `/api` routed to the API. The database is PostgreSQL 18 in the project itself, run by the [CloudNativePG operator](https://docs.cp.its.uu.nl/content/guides/cloudnativepg-operator/) of the UU OpenShift (`postgres.yaml`); the API gets its `DATABASE_URL` from the secret `mtool-db-app` that the operator creates. prd has a standby. There are no backups yet. On every push to `main`, CI pushes the images to GHCR (`ghcr.io/utrechtuniversity/mtool-<app>:main` and `:<sha>`).

There is one overlay per project in `deploy/openshift/overlays/`, and each one sets the namespace and the route hosts, under the cluster's wildcard domain `*.apps.cl01.cp.its.uu.nl`: acc on `mtool-admin-acc` and `mtool-acc`, prd on `mtool-admin` and `mtool`. `acc` (`geo-acc-mtool`) runs `:main` and `prd` (`geo-prd-mtool`) runs `:prd`. Both check their tag periodically through ImageStreams (about every 15 minutes) and roll out automatically, so a merge to `main` deploys to acc.

prd is also on `app.m-tool.org` (admin) and `study.m-tool.org` (participants), through the UU load balancer: `oc apply -k deploy/openshift/overlays/prd/m-tool-org` (both hosts as CNAME to `vpx-cl01.cp.its.uu.nl`; `APP_BASE_URL` and `PARTICIPANT_BASE_URL` in `mtool-api` set to them).

To promote to prd, publish a GitHub release (Releases → Draft a new release) with a new tag on a commit of `main` whose CI passed. The release workflow tags that commit's images with the release tag and `:prd`, without rebuilding them, and geo-prd-mtool rolls out. Pre-releases are not promoted. To roll back, re-run the Release workflow of an earlier release. Migrations only go forward: roll back only to a release with the same migrations, otherwise fix forward with a new release.

```bash
oc login ...   # "Copy login command" in the console
oc project geo-<env>-mtool   # env: acc or prd
oc create secret docker-registry ghcr --docker-server=ghcr.io \
  --docker-username=<github-user> --docker-password=<PAT with read:packages>
oc create secret generic mtool-api \
  --from-literal=APP_BASE_URL=https://<admin-host> --from-literal=PARTICIPANT_BASE_URL=https://<participant-host>   # the hosts of the overlay \
  --from-literal=SMTP_URL=<smtp-url> --from-literal=MAIL_FROM='M-Tool <noreply@<domain>>'

# once and after every change of the manifests:
oc apply -k deploy/openshift/overlays/<env>
# prd's pods only start once the first release has created :prd
```
