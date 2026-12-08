# Loome Admin — Setup Guide (one per branch)

Each branch (Sampit, Bandung, …) runs its own copy of this app: its own Neon
database and its own Vercel project, all from this same code.

## 1. Create the Neon database

1. Sign in at https://console.neon.tech (free plan: up to 100 projects).
2. Create a project for the branch, e.g. `loome-bandung`:
   - Region: **AWS Asia Pacific 1 (Singapore)**
   - Postgres version: **17**

   Or with the Neon CLI:
   ```
   neon projects create --name loome-bandung --region-id aws-ap-southeast-1 --pg-version 17 --cu 0.25
   ```
3. Fix the compute size at **0.25 CU** (min 0.25, max 0.25). The CLI command above
   already does this; in the console it's under **Branches → main → Compute → Edit**.
   The free plan gives 100 compute-hours per project per month; at 0.25 CU the
   database could stay awake 13 hours every day and still fit.
4. Create the tables: open the **SQL Editor** in the Neon console, paste the
   contents of `db/schema.sql` and run it.
5. Click **Connect**, keep **Connection pooling** on, and copy the connection
   string. That is `DATABASE_URL`.

Never point an uptime monitor or "keep-alive" pinger at the app: it would keep
the database awake around the clock and use up the free hours.

## 2. Settings

| Variable | What it is |
| --- | --- |
| `DATABASE_URL` | Neon pooled connection string (step 1.5) |
| `AUTH_SECRET` | Long random text (32+ characters), different per branch |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | The branch's login |
| `DASHBOARD_PIN` | PIN for Ringkasan and the revenue export |
| `NEXT_PUBLIC_BRANCH_NAME` | Branch name shown in the app, e.g. `Bandung` |
| `NEXT_PUBLIC_MAPS_LINK` | Google Maps link sent in WhatsApp messages. Leave it out until the branch has one: messages then skip the location (only Sampit falls back to Sampit's link) |

For running on your computer, copy `.env.local.example` to `.env.local` and fill
these in. `.env.local` is never committed.

## 3. Deploy to Vercel

1. In Vercel, **Add New → Project** and import this repository (one Vercel
   project per branch).
2. Before the first deploy, add every variable from step 2 under
   **Settings → Environment Variables** (Production).
3. Deploy. `vercel.json` already runs the server in Singapore (`sin1`), next to
   the database.

## Backups

Neon's free plan can restore the database to any moment in the last 6 hours.
For anything older, take a copy with `pg_dump`.
