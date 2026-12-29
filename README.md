# FleetFlow

FleetFlow is a JavaScript logistics and fleet-management learning project. It
has a Next.js App Router web app, an Express/Socket.IO API, PostgreSQL and
Prisma, optional Redis location caching, Leaflet/OpenStreetMap maps, and OSRM
driving routes.

## What is in this repo

- `apps/web`: responsive landing page, login/signup, role-specific portals,
  shipment tracking, Leaflet map, Recharts analytics, and role-aware middleware.
- `apps/api`: Zod-validated Express API, HTTP-only JWT cookie auth, role checks,
  Socket.IO rooms, admin CRUD, driver location/status updates, customer
  shipment scoping, public tracking, analytics, Helmet, CORS, and login limits.
- `packages/database/prisma`: PostgreSQL models for users, drivers, vehicles,
  warehouses, shipments, status history, location history, and tracking IDs.
- `docker-compose.yml`: local PostgreSQL 16 and Redis 7.
- `packages/database/prisma/seed.js`: repeatable demo data for local testing.

## Run locally (Windows PowerShell)

Requirements: Node.js 20+ and npm. Docker Desktop is needed only for the local
PostgreSQL/Redis option; Redis can be stopped because the API falls back to
memory for the latest driver locations.

1. Copy the environment template and start the local services:

   ```powershell
   Copy-Item .env.example .env
   docker compose up -d
   ```

2. Open `.env`. Replace `JWT_SECRET` and `ADMIN_SETUP_KEY` with two different,
   private random strings of at least 32 characters. For a quick local
   PowerShell-generated value:

   ```powershell
   $bytes = New-Object byte[] 48
   $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
   $rng.GetBytes($bytes)
   [Convert]::ToBase64String($bytes)
   $rng.Dispose()
   ```

   Set `DATABASE_URL` to
   `postgresql://fleetflow:fleetflow_local@localhost:5432/fleetflow?schema=public`.
   Keep `.env` private; it is ignored by Git.

3. Install, migrate, and seed:

   ```powershell
   npm install
   npm run db:generate
   npm run db:migrate -- --name init
   npm run db:seed
   ```

4. Start both apps with one command:

   ```powershell
   npm run dev
   ```

   - Web: <http://localhost:3000>
   - API health: <http://localhost:4000/health>
   - Database browser: `npm run db:studio`

`npm run db:migrate` creates/updates the database schema. `npm run db:seed`
adds the demo accounts and shipments. To start over, remove the local database
volume only if you intend to erase its data: `docker compose down -v`.

## Demo accounts

Seeded users share the password configured by `SEED_DEMO_PASSWORD` in `.env`
(the template default is `FleetFlowDemo!2026`):

| Role | Email |
| --- | --- |
| Admin | `admin@fleetflow.local` |
| Driver | `driver1@fleetflow.local` through `driver5@fleetflow.local` |
| Customer | `maya@fleetflow.local`, `noah@fleetflow.local` |

Seed tracking IDs are `FF-900001` through `FF-900020`. You can also create a
customer account from the login screen. For an empty database without seed
data, choose “First time setup” on login and enter the `ADMIN_SETUP_KEY` from
`.env` to create the first administrator; that endpoint refuses to create a
second admin.

## Main flows to try

1. Sign in as the admin and open **Shipments → Create shipment**. Enter sender
   and receiver details, pickup/drop-off coordinates, weight, delivery time,
   and an available driver/vehicle. Shipment IDs are generated as `FF-######`.
   The API checks availability and vehicle capacity before assignment.
2. Sign in as the assigned driver in another browser/private window. Update
   status in order, or use **Simulate movement** to walk the driver along the
   OSRM route. **Share my GPS** uses browser geolocation when permission is
   granted.
3. Track the shipment at `/track/FF-######` without signing in. The customer
   can also register using the same receiver email and see only shipments
   associated with that account in **My shipments**.
4. Use **Live map** and **Analytics** in the admin sidebar for current driver
   locations, daily deliveries, on-time rate, average delivery duration, and
   driver performance.

## API outline

- Auth: `POST /api/auth/register`, `/login`, `/logout`,
  `/bootstrap-admin`; `GET /api/auth/me`.
- Admin: `/api/admin/dashboard`, `/drivers`, `/vehicles`, `/warehouses`,
  `/shipments`, `/live-locations`, and `/api/admin/analytics`.
- Driver: `GET /api/driver/shipments`, `PATCH /api/driver/shipments/:id/status`,
  `POST /api/driver/location`.
- Customer: `GET /api/customer/shipments` (only the signed-in customer’s
  records).
- Public: `GET /api/track/:trackingId` returns tracking-safe status, timeline,
  route, and latest driver location only.

Auth tokens are signed JWTs in `HttpOnly` cookies (not browser storage).
Passwords are hashed with bcrypt. API mutations validate input with Zod and
check the account role on the server. Socket.IO driver/admin subscriptions
require the matching role; public tracking updates expose the same limited
shipment data as the public tracking page.

## Free hosted service options

The local Compose values above are for local development only. Choose one
PostgreSQL provider and optionally one Redis provider, then set the variables
in the API service and in the web build environment.

### PostgreSQL: Neon

Create a Neon project/database and copy its connection URI from the Neon
dashboard. The value format is:

```dotenv
DATABASE_URL="postgresql://<NEON_USER>:<NEON_PASSWORD>@<NEON_HOST>/<NEON_DATABASE>?sslmode=require"
```

Use the complete URI Neon provides (including any `channel_binding` option if
present); do not include the angle-bracket placeholders literally.

### PostgreSQL: Supabase

Use the Supabase project’s PostgreSQL connection string. A direct connection
uses this format:

```dotenv
DATABASE_URL="postgresql://postgres:<SUPABASE_DB_PASSWORD>@db.<PROJECT_REF>.supabase.co:5432/postgres?sslmode=require"
```

If the deployment host needs Supabase’s pooler, copy the pooler connection URI
from **Connect** in the Supabase dashboard instead. Set the password and host
from your project; do not commit them.

Run `npm run db:deploy` once after deploying the API to apply checked-in
migrations. Do not run `prisma migrate dev` against production.

### Redis: Upstash (optional)

Create a Redis database and use the TLS URL shown in Upstash:

```dotenv
REDIS_URL="rediss://default:<UPSTASH_PASSWORD>@<UPSTASH_HOST>:<UPSTASH_PORT>"
```

Without this setting or when Redis is unreachable, location caching uses
in-memory storage. PostgreSQL `LocationLog` history remains the durable record.

## Deploy the web and API

1. Create a PostgreSQL database on Neon or Supabase and configure `DATABASE_URL`
   for the API.
2. Deploy the monorepo root as a Render or Railway Node service using Node
   20+. Use build command `npm install && npm run db:generate` and start command
   `npm run start --workspace @fleetflow/api`. The API listens on the host's
   `PORT` (or `API_PORT` when explicitly set); configure `JWT_SECRET`,
   `WEB_ORIGIN`, and optionally
   `REDIS_URL` and `OSRM_BASE_URL`. Set a new random `ADMIN_SETUP_KEY` if you
   are bootstrapping the administrator.
3. Run `npm run db:deploy` against the hosted database before logging in.
   Optionally run `npm run db:seed` for a demo-only deployment; seeded
   credentials are not appropriate for a public production service.
4. Deploy `apps/web` to Vercel. Set `NEXT_PUBLIC_API_URL` to the public API URL
   (for example `https://your-api.onrender.com`) and set `JWT_SECRET` to the
   same value as the API so Next.js middleware can verify role cookies.
5. Set the API’s `WEB_ORIGIN` to the exact Vercel origin
   (for example `https://your-fleetflow.vercel.app`). Production cookies use
   `Secure` and `SameSite=None` so the Vercel frontend can call the separate API
   host. Use HTTPS for both services.

The public OSRM demo endpoint is suitable for development demos, not a
high-volume production workload. For a public project, use a hosted routing
service with a documented free tier or run OSRM yourself and set
`OSRM_BASE_URL`.

## Current limitations

- In-memory location fallback is per API process and is lost on restart; use
  Redis when multiple API instances or durable latest-location cache are
  needed. Location history is still persisted in PostgreSQL.
- Browser GPS needs user permission and an HTTPS origin outside localhost.
- Free hosting limits and provider connection-string formats can change; use
  the exact current URI shown in the provider dashboard.
