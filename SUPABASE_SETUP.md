# UNG Find — Supabase Setup & Deployment Guide

This guide covers everything required to connect **UNG Find** to a live Supabase project (Authentication, PostgreSQL database with Row Level Security, and optional private photo Storage).

## 1. Create a Supabase Project

1. Sign in to [Supabase](https://supabase.com/dashboard) and create a new project.
2. Open **Project Settings → API** and copy:
   - **Project URL** → `VITE_SUPABASE_URL`
   - **anon public key** → `VITE_SUPABASE_ANON_KEY`
3. **Security warning:** Never copy or expose the `service_role` secret key in browser code or `VITE_*` variables.

## 2. Configure Environment Variables

Add the following variables to your local `.env` (or your hosting environment secrets panel; see `.env.example`):

```env
VITE_SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co"
VITE_SUPABASE_ANON_KEY="YOUR_SUPABASE_ANON_PUBLIC_KEY"

# Optional photo uploads (set to "true" after Step 6)
VITE_ENABLE_SUPABASE_STORAGE="true"
VITE_SUPABASE_STORAGE_BUCKET="report-photos"
```

## 3. Apply PostgreSQL Schema & Row Level Security (RLS)

Run `supabase/migrations/0001_initial_schema.sql` using either the **Supabase SQL Editor** or the Supabase CLI (`supabase db push`).

This creates and protects:
- `public.admin_accounts` — explicit admin allowlist (no self-write access).
- `public.profiles` — UNG member profiles (`student`, `lecturer`, `staff`) with triggers blocking role self-escalation.
- `public.reports` — public-safe lost/found listings (no reporter email, phone number, or private identifying notes).
- `public.report_private_details` — restricted reporter name/email and private verification details visible only to the reporter and authorized administrators.
- `public.claims` — private ownership claims restricted to the claimant and authorized administrators (`Found` items only).
- `public.admin_audit_logs` — immutable audit trail recording who performed each moderation or handover action and when.

## 4. Configure Google OAuth (Supabase + Google Cloud Console)

Google Sign-In and Sign-Up both use Supabase Google OAuth without asking for a password.

### In Google Cloud Console
1. Open **APIs & Services → OAuth consent screen** and configure the app details (Authorized domain: `supabase.co`).
2. Open **APIs & Services → Credentials → Create Credentials → OAuth client ID** (Application type: **Web application**).
3. Under **Authorized redirect URIs**, add the callback URL shown in Supabase:
   ```text
   https://<YOUR_PROJECT_REF>.supabase.co/auth/v1/callback
   ```
4. Copy the generated **Client ID** and **Client Secret**.

### In Supabase Dashboard
1. Go to **Authentication → Providers → Google**, enable it, and paste the Google **Client ID** and **Client Secret**.
2. Go to **Authentication → URL Configuration**:
   - Set **Site URL** to your primary app URL (e.g. `http://localhost:3000` in development, or your production URL).
   - Under **Redirect URLs**, add every URL where users sign in (for example `http://localhost:3000/**` and your hosted app URLs `https://.../**`).

> **Domain Enforcement:** After Google returns to the app, accounts whose parsed, lowercased email domain is neither `ung.ac.id` nor an official subdomain ending in `.ung.ac.id` (such as `@mahasiswa.ung.ac.id`) are automatically signed out and shown the *"Access isn't available yet"* message. PostgreSQL RLS (`public.is_ung_user()` / `public.is_ung_email()`) also rejects lookalike and external domains at the database layer. *(If you previously ran `0001_initial_schema.sql`, also run `supabase/migrations/0003_allow_ung_subdomains.sql` in the SQL Editor.)*

## 5. Authorize Staff Administrators

By default, every verified UNG user (`@ung.ac.id` or official subdomain) is created as a `member` and **cannot** grant themselves administrator privileges. To authorize an administrator:

1. Have the authorized staff member sign in once with their UNG Google account (`@ung.ac.id` or official `.ung.ac.id` subdomain).
2. Look up their `id` (UUID) in **Supabase Dashboard → Authentication → Users**.
3. Run the following SQL in the **Supabase SQL Editor** (runs with elevated SQL Editor privileges):

```sql
INSERT INTO public.admin_accounts (user_id, granted_by, notes)
VALUES ('<USER_AUTH_UUID>', 'campus-ops-lead', 'Authorized UNG Find staff administrator')
ON CONFLICT (user_id) DO NOTHING;
```

*(Alternatively, assign `app_metadata` `{ "role": "admin" }` via the Supabase Admin API / Auth server SDK—never `user_metadata`.)*

If no administrator accounts are added, the Administrator Dashboard remains unavailable to all users.

## 6. Optional Photo Storage Setup (Not Required)

All reporting and claiming flows work without Supabase Storage. If you want to enable optional photo attachments:

1. For a new setup, run `supabase/migrations/0002_optional_storage.sql` in the **Supabase SQL Editor**. If migration 0002 was already applied, run `supabase/migrations/0003_limit_report_photo_size.sql` to update the existing bucket. The bucket remains private and accepts compressed WebP images up to 1 MiB.
2. Set `VITE_ENABLE_SUPABASE_STORAGE="true"` and rebuild/redeploy the app.

The app compresses JPG, PNG, and WebP photos on the user's device, scales large images down, and uploads WebP files under `reports/<user_id>/<report_id>/`. The private bucket (`public = false`) only returns short-lived signed URLs to authorized users. The 1 MiB per-file cap helps conserve storage; total Supabase project storage is still subject to its plan quota.

## 6.1 Share Pending Reports with the UNG Community

By default, reports awaiting review are visible only to their reporter and administrators. To let signed-in, verified UNG accounts see the public report summary and photo while it is marked **Pending Review**, run `supabase/migrations/0004_share_pending_report_summaries.sql`. Rejected reports, reports needing more information, reporter contact details, and private verification notes remain restricted. Reports continue to require administrator review before claims can be submitted.

## 7. Deploy to Netlify

This project includes `netlify.toml` and `public/_redirects` configured for static Vite SPA hosting (`npm run build` → `dist/`).

### Option A — Deploy via Git (Recommended)
1. Push this repository to GitHub, GitLab, or Bitbucket.
2. In [Netlify](https://app.netlify.com), choose **Add new site → Import an existing project**.
3. Netlify automatically detects `netlify.toml`:
   - **Build command:** `npm run build`
   - **Publish directory:** `dist`
   - **Node version:** `22`
4. Open **Site configuration → Environment variables** and add:
   - `VITE_SUPABASE_URL` = your Supabase Project URL
   - `VITE_SUPABASE_ANON_KEY` = your Supabase `anon` public key
   - Optional: `VITE_ENABLE_SUPABASE_STORAGE` (`"false"` or `"true"`) and `VITE_SUPABASE_STORAGE_BUCKET` (`"report-photos"`)
5. Trigger **Deploy site** (environment variables are baked into the Vite client bundle during `npm run build`, so always redeploy after changing them).

### Option B — Deploy via Netlify CLI
1. Install and log in: `npm i -g netlify-cli && netlify login`
2. Set environment variables in Netlify (`netlify env:set VITE_SUPABASE_URL "..."` and `netlify env:set VITE_SUPABASE_ANON_KEY "..."`) or configure them in the Netlify Dashboard.
3. Run `npm run build && netlify deploy --prod --dir=dist`.

### Required Supabase OAuth Update for Netlify URL
After Netlify assigns your domain (e.g., `https://ung-find.netlify.app`):
1. Open **Supabase Dashboard → Authentication → URL Configuration**.
2. Set **Site URL** to `https://<YOUR-NETLIFY-SITE>.netlify.app` (or keep your custom domain if attached).
3. Add to **Redirect URLs**:
   - `https://<YOUR-NETLIFY-SITE>.netlify.app/**`
   - `https://*--<YOUR-NETLIFY-SITE>.netlify.app/**` (optional, for Netlify Deploy Previews)


