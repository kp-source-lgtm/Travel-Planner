# Travel planner

[![CI](https://github.com/kp-source-lgtm/Travel-Planner/actions/workflows/ci.yml/badge.svg)](https://github.com/kp-source-lgtm/Travel-Planner/actions/workflows/ci.yml)

Angular + TypeScript travel planner with validated domain data, a local Fastify + SQLite trip API, and reusable UI components.

## Run and verify

- `npm start`: runs the trip API (http://127.0.0.1:3000) and the Angular dev server (http://localhost:4200) together; `/api` is proxied to the API. Requires Node 24+.
- `npm run start:api` / `npm run start:web`: either one on its own.
- `npm run check`: architecture boundaries, server type check, production build, and frontend and server tests.
- `npm run e2e`: end-to-end tests in Chromium against a throwaway database (first run: `npx playwright install chromium`). See [e2e/README.md](./e2e/README.md).
- `npm run verify`: everything CI runs (`check`, then `e2e`, then a short failure summary). Run it before calling work done.
- `npm run format:check`: Prettier check of the source, server, test and script files.
- `npm run hooks:install`: once per clone, enables the pre-commit hook (architecture check and Prettier on staged files).
- `npm test -- --watch=false`: frontend tests only.
- `npm run test:server`: server tests only (in-memory SQLite).
- `npm run check:architecture`: enforce allowed dependencies and reject dependency cycles.
- `npm run check:secrets`: refuse committed secrets (local `.env` and maps config files, private keys, Google/AWS/GitHub credentials). The pre-commit hook runs it on staged changes; `check` and CI run it on every tracked file.
- `npm run reset-password -- <username>`: set a new password for a local account (prompts for it) and sign that account out everywhere. There is no email-based reset.

## Run with Docker

Needs Docker Desktop (or Docker Engine with Compose). No Node install required.

```sh
cp .env.example .env          # optional: add MAPS_API_KEY for Google Maps
docker compose up --build -d  # builds both images and starts them
```

Open http://localhost:8080. Two containers run:

- `web`: nginx serving the Angular build and forwarding `/api` to the API. Published on `127.0.0.1` only, so the app is reachable from this computer and not from your network.
- `api`: the Fastify + SQLite API, not published at all. Accounts and trips are kept in the `trip-data` volume.

Useful commands:

- `docker compose logs -f`: follow both containers' logs.
- `docker compose down`: stop; your data stays in the volume. `docker compose down -v` also deletes it.
- `docker compose exec api node reset-password.cjs <username>`: reset a local account's password inside the running container (it prompts for the new one).
- `docker compose ps`: both containers should show `healthy`.
- `npm run smoke`: read-only checks that the running containers are wired up correctly (headers, caching, `/api` proxying, the API's host guard).

The images are built from one multi-stage [Dockerfile](./Dockerfile) (`--target api` and `--target web`); nginx's configuration is in [deploy/nginx](./deploy/nginx). Both run as non-root users with read-only filesystems and no Linux capabilities. `npm run build:server` produces the API bundle the `api` image runs.

## Continuous integration

[`.github/workflows/ci.yml`](./.github/workflows/ci.yml) runs on every push and pull request:

| Job                          | What it does                                                                                                                                                                                                                                                                                                                                                               |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check` (Ubuntu and Windows) | secrets, architecture, type check, build, unit tests                                                                                                                                                                                                                                                                                                                       |
| `e2e`                        | Playwright suite in Chromium                                                                                                                                                                                                                                                                                                                                               |
| `dockerfile lint`            | hadolint                                                                                                                                                                                                                                                                                                                                                                   |
| `dependency scan`            | Trivy on `package-lock.json` (the API image holds a bundle, which an image scan cannot see into)                                                                                                                                                                                                                                                                           |
| `images`                     | builds both images, scans them with Trivy (fails on fixable HIGH/CRITICAL, full report in the Security tab), starts them with Compose, checks the API is unpublished and both run as non-root, runs `npm run smoke -- --with-signup`, restarts the API to prove data persists; on `main` only, pushes those same images to `ghcr.io/<owner>/travel-planner-api` and `-web` |

Every action is pinned to a commit SHA, jobs get the least permissions they need, and Dependabot opens weekly PRs for npm packages, actions and base images, each of which must pass this pipeline.

## Secrets and the Google Maps key

The Maps key is a browser key: Google sends it to every visitor's browser, so it cannot be hidden from users. What matters is that it never lands in git or an image, and that Google only honours it from the right places.

- **Where it lives:** `.env` (Docker) and `public/maps-config.local.json` (`npm start`). Both are ignored by git and excluded from Docker builds; the `web` container writes the browser config from the environment at start-up. Templates: `.env.example`, `public/maps-config.example.json`.
- **Guard rails:** `npm run check:secrets` in the pre-commit hook and in CI blocks these files and credential-shaped strings, even after `git add -f`.
- **Restrict the key** in Google Cloud Console (APIs & Services > Credentials):
  - Application restriction, Websites: `http://localhost:4200/*`, `http://localhost:8080/*`, `http://127.0.0.1:8080/*`.
  - API restriction: only the Maps APIs the app calls (Maps JavaScript API; Places API if place search is used).
  - Quotas: cap daily requests for each enabled API, and set a billing budget alert.
- **If a key leaks** (committed, pasted, shared): create a replacement, update `.env` and the local config, then delete the old key. Removing it from git history alone does not make it safe.

Create an account at `/sign-up` (or sign in at `/sign-in`); every trip belongs to the signed-in account. The first account created also receives any trips saved before accounts existed. Then open `/trips` to see saved trips, or `/trips/new` to create one with a name, destination, inclusive date range, currency, budget, and destination time zone. Empty itinerary days are generated automatically. `/trips/tokyo-demo` remains an optional sample and is created only when no saved demo exists. Adds, edits, deletes and resets are persisted after each successful action to `data/travel-planner.db` on this machine. Accounts are local to this machine and the API listens on localhost only; this is not cloud synchronization.

## Structure

```text
src/app/
  core/
    domain/          Framework-independent types, constructors, validation, commands, selectors
    data/            Demo fixture
    data-access/     Async repository contract, HTTP adapter (default) and localStorage adapter
    state/           Page-scoped signal store and operation states
  features/
    activities/
      activity-form/ Store-independent add/edit form
      activity-card/ Display component with edit/delete outputs
    trips/
      trip-list-page/ Saved-trip catalog and optional demo link
      create-trip-page/ Creation orchestration and unsaved-draft protection
      trip-form/     Reusable trip details form
      trip-page/     Route container, commands, draft protection, feedback
      budget-summary/
  shared/            Pure money formatting pipe
  testing/           In-memory repository test adapter
  app.*              Application shell, dependency wiring and lazy routes
server/
  db/                SQLite connection, migrations and transactional trip store
  routes/            Fastify /api/trips routes
  app.ts, main.ts    API factory (testable with inject) and the loopback listener
deploy/nginx/        nginx site config, security headers, maps-config startup script (web image)
Dockerfile           Multi-stage build for the api and web images
compose.yaml         Runs both containers locally
```

See [ARCHITECTURE.md](./ARCHITECTURE.md) for design decisions and extension recipes, [docs/DESIGN_CLASS_DIAGRAM.md](./docs/DESIGN_CLASS_DIAGRAM.md) for the living UML class diagrams, [docs/REQUIREMENTS.md](./docs/REQUIREMENTS.md) for the functional and non-functional requirements catalog, and [docs/SQLITE_BACKEND_PLAN.md](./docs/SQLITE_BACKEND_PLAN.md) for the SQLite backend implementation plan.
