# M-Tool: developer documentation

For a developer who takes over M-Tool: how the code is organised, how the data are stored, and how it is tested. Installation and deployment are in `operations.md`; the local setup and the commands are in the README in the repository root.

## Contents

- [Background](#background)
- [Repository](#repository)
- [Architecture](#architecture)
- [API](#api)
- [Data model](#data-model)
- [Participant flow and results](#participant-flow-and-results)
- [Tests](#tests)
- [Making changes](#making-changes)

## Background

M-Tool was first written in Clojure (Konrad's version, deployed in Heidelberg), then partly rebuilt by another developer (Surya). The current code is a TypeScript rebuild of the Heidelberg version, described in "M-Tool Current Functionality Reference" (11 November 2026), with the tickets of the later milestones on top. Comments in the code refer to the reference version (for example `mtool_web/core.cljs`) and to GitHub issue numbers (`#36`); the issue explains why something is the way it is. The CSV export, the study settings and the paths of both web apps follow the reference version, so data and links of the old tool keep their meaning.

The previous versions are kept outside git in `legacy/` for reference; the Clojure code is also on the branch `main-legacy`.

## Repository

A pnpm monorepo (Node 24, `pnpm-workspace.yaml`):

```
apps/api           Fastify server, Drizzle ORM on PostgreSQL
apps/admin         Researcher site: React Router 7 (framework mode, ssr: false), Tailwind
apps/participant   Participant app and offline app: React Router 7 (ssr: false), service worker in sw/
packages/schemas   Zod schemas and types shared by API and apps: study settings, results, API bodies
packages/mapping   The mapping canvas (Fabric.js), its geometry, the bar chart, the participant step order
packages/export    CSV export and the screenshots of Mapping screens (SVG rendered with resvg)
packages/ui        Shared React components (shadcn/ui on Radix) and styles
e2e/               Playwright tests
deploy/            Dockerfiles, nginx configuration, OpenShift manifests
docs/              This documentation, changelogs and delivery notes
```

The packages are consumed as TypeScript source (`workspace:` dependencies); there is no separate build step for them. The API runs its TypeScript directly with Node's type stripping, so its code uses `.ts` import paths and no TypeScript-only syntax such as enums.

## Architecture

```
browser (admin)        browser (participant, or tablet offline)
      |                          |
  nginx: static build        nginx: static build + service worker
      |                          |
      +------- /api -------------+
                 |
           API (Fastify)  ----  PostgreSQL
                 |
           media volume (MEDIA_DIR)
```

- **Both web apps are static single-page apps.** React Router runs in framework mode with `ssr: false`; `react-router build` produces `build/client`, served by nginx with a fallback to `index.html`. Routes are in `app/routes.ts`; the paths are those of the reference version without its `#/`.
- **Admin** keeps the logged-in account in `app/lib/store.ts` and calls the API through `app/lib/api.ts`, which parses each response with the schema from `@mtool/schemas`. Study creation (`routes/study-creation.tsx`) edits a draft of `StudySettings` and validates it with the same schema the API uses.
- **Participant app** loads a study with `GET /api/session-data?study-id=...` (the settings turned into what a participant needs, `services/participant-study.ts`), runs the steps of `packages/mapping/src/flow.ts`, and saves the results with `POST /api/session-data` while the participant works (`app/lib/autosave.ts`, retried on failure). The participant ID and progress live in `sessionStorage`/`localStorage` (`app/lib/session.ts`), so a reload continues the same participant and a new opening of the link starts a new one.
- **Offline app** (`/offline`): see `docs/offline.md`. The study and its media are stored on the device (IndexedDB and Cache Storage), results are queued and uploaded when online.
- **Canvas.** `packages/mapping/src/mapping-canvas.ts` is the Mapping screen and the Practice task: left panel with icons, drawing area, right panel with the arrow buttons, zoom. It works in a fixed coordinate system scaled to the screen (`geometry.ts`), so a model looks the same on every screen size. `mapping-svg.ts` draws a saved result as SVG, for the screenshots export and the help image of a Practice task.
- **Media** are stored as files in `MEDIA_DIR/<account id>/<file name>` and served by the API on `/api/files/`. Studies refer to a medium by that link; the default media of the reference version are files of the participant app under `/participant/`.

## API

All routes are under `/api` (`apps/api/src/app.ts`, routes in `src/routes/`). Bodies and responses are validated with Zod schemas through `fastify-type-provider-zod`; a response that does not match its schema is an error, so the schemas in `@mtool/schemas` are the contract between API and apps.

| Route | |
|---|---|
| `GET /health` | Status and database check |
| `POST /accounts`, `PUT /accounts/verify`, `POST /resent-verification` | Register and verify by email |
| `POST /login`, `POST /logout`, `GET /me`, `DELETE /accounts/me` | Session, own account |
| `POST /reset-request`, `PUT /accounts/reset-password` | Password reset by email |
| `GET/POST /media`, `PATCH/DELETE /media/:id` | Media: list, upload (multipart), rename or move, delete |
| `GET/POST /media-folders`, `PATCH/DELETE /media-folders/:id` | Media folders |
| `GET/POST /studies`, `GET/PUT/DELETE /studies/:id`, `POST /studies/:id/duplicate` | Studies |
| `GET /studies/:id/session-data.csv`, `GET /studies/:id/screenshots.zip` | Export |
| `GET/POST /practice-tasks`, `GET/PUT/DELETE /practice-tasks/:id`, `POST /practice-tasks/:id/duplicate` | Practice tasks |
| `GET /session-data`, `POST /session-data` | Participant app: load a study, save results (no login) |
| `GET /files/<account id>/<file>` | Uploaded media (no login, as in the reference version) |

Authentication (`src/auth.ts`): `POST /login` sets an HTTP-only cookie `mtool_session` (path `/api`, `SameSite=Strict`) with a random token; the database stores only its hash in `login_sessions`, valid for 2 hours. Routes of an account use the `requireAccount` pre-handler and always filter on the account ID. Passwords are hashed with scrypt (`services/passwords.ts`). Emails go through nodemailer (`services/mailer.ts`); without `SMTP_URL` they are logged.

## Data model

Tables in `apps/api/src/db/schema.ts` (Drizzle, column names in snake_case):

| Table | Contents |
|---|---|
| `accounts` | Email, password hash, verified |
| `account_tokens` | One-time tokens (hash) for verification and password reset, with expiry |
| `login_sessions` | Login tokens (hash) with expiry |
| `media_folders` | Folder tree per account (`parent_id`) |
| `media` | Uploaded file per account: type, name (unique per account and type), folder, note, file name, size |
| `studies` | Per account: `settings` (jsonb, `StudySettings`), created and updated time |
| `practice_tasks` | Saved Practice tasks per account: name, `task` (jsonb, `PracticeTask`) |
| `participant_sessions` | Per study and participant ID: start, duration, finish time, and the results of Mapping screen 1 and 2 and the bar chart (jsonb) |

Everything that belongs to an account is deleted with it (`on delete cascade`); so are the sessions of a deleted study.

The study itself is one jsonb document, `StudySettings` in `packages/schemas/src/study.ts`, with the structure of the reference version. New settings are added as optional fields, with a comment on what their absence means, so studies saved earlier keep loading; do the same for new fields. The results (`MappingResult`, `BarChartResult` in `packages/schemas/src/participant.ts`) hold the arrows as `[from, to, weight]` by icon name, and the layout of the icons for the screenshots. Each result has a `version`; the API keeps the newest when uploads arrive out of order, and refuses changes after the participant submitted (`finished_at`).

Migrations are SQL files in `apps/api/src/db/migrations/`, generated by `pnpm db:generate` from the schema and applied by `pnpm db:migrate` (in production by the init container). Changes to the jsonb documents need no migration as long as they are backwards compatible.

## Participant flow and results

The order of the steps (`packages/mapping/src/flow.ts`): welcome, consent, introduction video and Practice task (unless skipped), then per active screen its instruction (video, text or none) and the screen itself, then the thank-you screen and the survey link. The participant ID is generated in the browser and sent with every save; the API creates the session on the first save. `packages/export/src/csv.ts` turns sessions into the CSV of the reference version (one row per arrow or bar), with extra columns at the end.

## Tests

| Kind | Where | Run |
|---|---|---|
| Unit tests (Vitest) | `*.test.ts` next to the code, in every package and app | `pnpm test` |
| API tests against PostgreSQL | `apps/api/src/**/*.test.ts` | `DATABASE_URL=... pnpm test`; skipped without `DATABASE_URL` |
| Browser tests (Playwright) | `e2e/*.spec.ts` | `pnpm build && pnpm e2e` |
| Screenshot comparison | `e2e/visual.spec.ts`, baselines in `e2e/visual.spec.ts-snapshots/` | part of `pnpm e2e` |
| Performance (#69) | `e2e/performance.spec.ts`, report `e2e/performance-report.mjs` | part of `pnpm e2e` |

- The e2e tests run against the production builds (`vite preview`) and start the API with `DEV_MAILBOX=true`, which exposes sent emails on `/api/dev/mails` so tests can follow verification links. They use the database in `DATABASE_URL`; use a separate one (for example `mtool_e2e`, migrated first), since the tests create many accounts. Stop `pnpm dev` first, or the tests reuse its API without the mailbox and fail.
- Projects: Chromium, Firefox and WebKit for the desktop tests, an iPad and an Android tablet for touch, and `visual` for the screenshots. The screenshot baselines exist per platform: `darwin` is made locally, `linux` in CI. After an intended change of the look, update with `pnpm e2e --project=visual --update-snapshots`; CI uploads new Linux baselines as an artifact when they are missing.
- Helpers for accounts and the canvas are in `e2e/helpers.ts` and `e2e/canvas.ts`; `canvas.ts` computes where icons and arrow buttons are, so tests can draw a model.
- CI (`.github/workflows/ci.yml`) runs lint, typecheck, unit and API tests, and the e2e tests on every pull request and push to `main`; only then are the images built and, on `main`, pushed to GHCR, from where acc rolls them out. A GitHub release promotes them to prd (`.github/workflows/release.yml`).

## Making changes

- Work on a branch per issue and open a pull request; CI must pass before merging.
- Check `pnpm lint`, `pnpm typecheck` and `pnpm test` (with `DATABASE_URL`) before pushing; run the e2e tests that cover the change.
- A new study setting: add it optionally to `studySettings` in `packages/schemas`, to the draft in `newStudy`, to Study creation, to `toParticipantStudy` in the API if participants need it, and to the participant app.
- A change to a table: edit `schema.ts`, run `pnpm db:generate`, commit the generated SQL and snapshot.
- The changelogs and delivery notes in `docs/` describe per milestone what was delivered and how to test it, with the acceptance criteria per ticket.
