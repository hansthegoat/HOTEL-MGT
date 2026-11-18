# Megalos Charis Inn staff app

Back-office app for Megalos Charis Inn, a small serviced-apartment hotel in Ghana. Staff use it for bookings, the front desk, housekeeping, maintenance, payments (cashless: MoMo and card through Paystack, bank transfer for companies). What it should do is in `PRODUCT.md`; how it should look is in `DESIGN.md`.

## Stack

TanStack Start (React 19, TanStack Router and Query), Tailwind CSS v4, shadcn/ui, Supabase (auth, Postgres with row-level security, edge functions). Deployed on Vercel.

## Run it

```
npm install
cp .env.example .env.local   # then fill in the values
npm run dev
```

Environment variables (see `.env.example`):

- `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`: the Supabase project the app talks to.
- `VITE_ERROR_REPORT_URL` (optional): where scrubbed error reports are sent. Monitoring is off when unset.
- `VITE_APP_VERSION` (optional): label attached to error reports.

## Tests and checks

```
npx vitest run
npx tsc --noEmit
npx vite build --mode development
```

## Database

Schema changes live as SQL scripts in `docs/database/`. They are applied by hand, after the owner approves, and tested first in a dry run that is rolled back. Edge function sources are in `edge-functions/`.

## Deploy

Vercel builds and deploys from the `main` branch.
