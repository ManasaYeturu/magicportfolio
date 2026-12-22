# MagicPortfolio

An independent Vue 3 + TypeScript frontend and Express + TypeScript backend, using PostgreSQL and Prisma. This repository is the application root; the AI provider is optional and is not required to start Phase 1.

## Requirements

- Node.js 22 or newer and npm
- Docker Desktop with Docker Compose

## Windows setup (CMD)

Open Command Prompt and run:

```cmd
cd /d C:\Users\maana\OneDrive\Desktop\MagicPortfolio\MagicPro
if not exist .env copy .env.example .env
```

If `.env` already exists, do not overwrite it; update only the port in its `DATABASE_URL` to `55432` and preserve its other values, including any existing `CSRF_SECRET`.

Only if `CSRF_SECRET` is blank, generate a local signing secret, then open `.env` and set it to the printed value:

```cmd
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
notepad .env
```

Install dependencies, start the dedicated PostgreSQL service, generate Prisma Client, validate the schema, and apply the initial migration:

```cmd
npm install
docker compose up -d postgres
npm run db:generate
npm run db:validate
npm run db:migrate
npm run dev
```

Compose creates a separate `magicportfolio_dev` database, maps host port `55432` to container port `5432`, and uses the uniquely named `magicportfolio_phase1_pgdata` volume. It does not use or mount the SnapCV database or its volume. The compose password is for local development only; never use it in a deployed environment.

## Windows setup (PowerShell)

Alternatively, run these commands from PowerShell:

```powershell
Set-Location C:\Users\maana\OneDrive\Desktop\MagicPortfolio\MagicPro
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

If `.env` already exists, preserve its values and change only the `DATABASE_URL` port to `55432`. Only if `CSRF_SECRET` is blank, generate a value with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`, then set it in `.env`. Afterward, use the same `npm install`, `docker compose up -d postgres`, Prisma, and `npm run dev` commands shown in the CMD setup above.

## Start the application

The `npm run dev` command above starts both development servers. To run them separately, open two terminals in the MagicPro directory:

```cmd
npm run dev:web
```

```cmd
npm run dev:api
```

The web development server is at `http://localhost:5175`; the API is at `http://localhost:4000`. The Vite server proxies `/api` requests to Express. The API also serves the Vue SSR foundation at `http://localhost:4000/`.

To stop PostgreSQL without removing its data volume:

```cmd
docker compose stop postgres
```

Do not use `docker compose down -v` for routine stopping; that removes the dedicated MagicPortfolio volume.

## Verification

```cmd
npm run db:validate
npm run typecheck
npm test
npm run build
```

`npm run db:migrate` applies migrations only to the `DATABASE_URL` configured in the local `.env`. Check that it points to `magicportfolio_dev` on host port `55432` before running migrations.

## Application Features (Phases 1–9)

- **Authentication & Sessions:** Email/password registration with Argon2id hashing, `HttpOnly` cookie sessions, CSRF protection, email verification, password reset (with session revocation), active session management, and rate limiting.
- **Dashboard & Portfolio CRUD:** Multi-portfolio management with draft/published stats, rename, delete confirmation, and publishing controls.
- **Resume & GitHub Import:** PDF/DOCX resume upload with magic-byte + ZIP-bomb validation, public GitHub repository import, manual profile entry, and an editable review screen before applying.
- **Visual Website Builder:** 6 distinct responsive website templates (`modern-developer`, `minimal-professional`, `creative-designer`, `student-fresher`, `software-engineer`, `freelancer`), 12 website sections, full color/background/typography/layout/animation customization, Undo/Redo, Desktop/Tablet/Mobile preview, autosave, and image asset uploads.
- **Optional AI Assist:** Server-side OpenAI-compatible suggestions (`503 AI_NOT_CONFIGURED` when unconfigured) with Original vs. Suggested review (Accept, Edit & Apply, Reject).
- **Public SSR & Exports:** Server-side rendered `/p/:slug` public pages with dynamic SEO metadata, plus owner-only HTML, ZIP static website, and PDF exports with expiring download links.

See [DEPLOYMENT.md](./DEPLOYMENT.md) for production deployment instructions and `.github/workflows/ci.yml` for CI verification.
