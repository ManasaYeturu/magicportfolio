# MagicPortfolio Production Deployment Guide

## 1. Required Environment Variables

Configure these variables on your production host (never commit `.env` to Git):

```env
NODE_ENV=production
API_PORT=4000
WEB_ORIGIN=https://your-domain.com
APP_URL=https://your-domain.com
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/magicportfolio?schema=public
CSRF_SECRET=<generate-at-least-32-random-characters>
SESSION_TTL_DAYS=7

# Optional AI Provider (returns 503 AI_NOT_CONFIGURED when omitted)
AI_API_KEY=
AI_BASE_URL=https://api.openai.com/v1
AI_MODEL=gpt-4o-mini

# Optional SMTP Mailer (e.g. Gmail App Password)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-16-char-app-password
EMAIL_FROM=MagicPortfolio <your-email@gmail.com>
```

Generate a strong `CSRF_SECRET`:

```cmd
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

## 2. Build & Database Migration

```cmd
npm ci
npm run db:generate
npx prisma migrate deploy
npm run build
```

## 3. Start Production Server

The Express server serves the API (`/api/v1/*`), public portfolio SSR (`/p/:slug`), and the built Vue client assets (`apps/web/dist/client`):

```cmd
npm run start -w @magicportfolio/api
```

## 4. Reverse Proxy & Security Checklist

- Terminate TLS (HTTPS) in front of Express (e.g., Nginx, Caddy, or Cloudflare) so `Secure` cookies (`mp_session`, `mp_csrf`) are transmitted over HTTPS only.
- Ensure `WEB_ORIGIN` and `APP_URL` match your exact `https://` public origin.
- Back up PostgreSQL and the private `storage/` directory (or swap `StorageProvider` in `apps/api/src/services/storage.ts` to S3/R2).
- Never expose `AI_API_KEY` or `CSRF_SECRET` to client bundles.
