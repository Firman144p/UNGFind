# UNG Find — AI Studio Handoff

This file explains how to continue the existing UNG Find application in Google AI Studio without rebuilding it from a blank prompt.

## Import this project

1. Open Google AI Studio Build mode.
2. Choose **Add files (+) → Import from GitHub**.
3. Select `Firman144p/UNGFind` and branch `aistudio-work`.
4. Keep working on this branch. Netlify production auto-publishes `main`; do not switch to or push changes to `main` unless you intend to release them to the live website.

Repository: <https://github.com/Firman144p/UNGFind/tree/aistudio-work>

## Existing application

- Name: **UNG Find**, version `0.1.0-alpha`.
- Purpose: lost-and-found reports for verified UNG students, lecturers, and staff.
- Front end: React + TypeScript + Vite.
- Existing production site: <https://ungfind.netlify.app/>.
- Existing backend: the same Supabase project used by the production website. Do not create a Firebase project or a replacement database.
- Google OAuth and UNG email-domain checks are already implemented in the app.
- Report, claim, profile, and admin data use Supabase tables and Row Level Security.
- Report photos use the private `report-photos` bucket. The app converts JPG, PNG, or WebP on-device to WebP, capped at 1 MiB per photo.
- Reports in `Pending Review` are visible as public summaries to authenticated UNG accounts. Reporter contact details, private verification notes, rejected reports, and reports needing more information stay restricted.
- See `SUPABASE_SETUP.md` and `supabase/migrations/` for backend setup and policy history.

## Supabase configuration for the AI Studio preview

The imported source expects these build-time Vite variables:

```env
VITE_SUPABASE_URL=https://egxqksvjyatopaycfepf.supabase.co
VITE_SUPABASE_ANON_KEY=<the existing public anon/publishable key>
VITE_ENABLE_SUPABASE_STORAGE=true
VITE_SUPABASE_STORAGE_BUCKET=report-photos
```

Use the existing public anon/publishable key from the Supabase project or the Netlify environment. Never use or request the Supabase `service_role` key. The anon key is a client key; database and Storage access remain controlled by the existing RLS policies.

The production Netlify site already has its own environment variables. AI Studio does not automatically copy Netlify variables when it imports GitHub. Add the variables to the AI Studio app's build environment if the preview supports it, or keep the production site as the connected preview while preserving the repo source. Do not commit actual `.env` values to GitHub.

## Google sign-in in preview

The production redirect `https://ungfind.netlify.app/**` is already configured in Supabase. AI Studio's preview has its own origin, so Google sign-in may not redirect back until that exact preview URL is added to **Supabase → Authentication → URL Configuration → Redirect URLs**. Add only the exact AI Studio preview URL after it is known; keep the existing production URL. The Google OAuth provider callback remains the existing Supabase callback URL.

## Instructions for the AI Studio agent

```text
Continue the existing UNG Find project in this repository. First read AI_STUDIO_HANDOFF.md, SUPABASE_SETUP.md, and the existing source before changing anything.

Do not scaffold a new app, redesign the current UI, replace the backend, create Firebase, or change OAuth credentials. Preserve React + TypeScript + Vite, the existing responsive design and UNG logo, Supabase Auth/database/Storage, current UNG email-domain checks, and all existing RLS policies. Never request, expose, or commit a Supabase service_role key.

Keep development changes on branch aistudio-work. Do not push to main or publish/deploy unless I explicitly ask. Maintain compatibility with the current Netlify production site. Make small changes to the existing files, preserve private claim/contact/verification data, and run the existing TypeScript check and production build after code changes.
```

