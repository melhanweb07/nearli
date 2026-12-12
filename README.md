# Nearli

Nearli is a React and Supabase foundation for discovering approved local promotions and managing business promotion requests. It includes a responsive customer-facing site, Supabase-backed discovery and authentication, business-owner request tracking, an admin review/payment workflow, database-enforced role controls, manual subscriptions, engagement events, notifications and social-preview metadata.

The repository is an initial implementation, not a claim that every requested operational feature is already complete. The current connected flows and important follow-up work are called out below.

## Implementation plan

1. **Foundation and design system** — React, Vite, TypeScript, Tailwind, responsive page shell, navigation, empty/loading/error states.
2. **Supabase schema and security** — migrations for profiles, locations, categories, businesses, requests, posts, subscriptions, manual payments, likes, analytics, reports, notifications, audit logs, storage policies and RLS.
3. **Customer discovery** — search, category/location filtering, ranked paginated feed, public post pages, likes, tracked impressions/views/shares and share-preview metadata.
4. **Business-owner workflow** — auth, promotion request with image validation/upload, plan request, status tracking, event analytics and notifications.
5. **Admin workflow** — protected request review, manual payment confirmation, complimentary override with reason, subscription activation and gated publishing.
6. **Operational completion** — location/category management UI, business profile change approvals, report handling, subscription renewals/expiry notices, complete analytics and end-to-end/RLS testing.
7. **Production readiness** — configure real location data, verify domain/social crawler behaviour, add monitoring/rate controls, perform responsive/accessibility/security checks, and deploy.

Steps 1–5 have an initial implementation in this repository. Steps 6–7 are not complete; review the “Current scope” section before deploying for real users.

## Stack

- React 19, Vite, TypeScript, Tailwind CSS, React Router
- Supabase Auth, Postgres, RLS, Storage and Realtime notifications
- TanStack Query, React Hook Form, Zod, Framer Motion, Lucide, Sonner and Recharts
- Vercel serverless metadata handler for social crawlers

## Local setup

Requirements: Node.js 20+ and npm.

```powershell
npm install
Copy-Item .env.example .env
# Fill the Supabase values in .env
npm run dev
```

`npm run build` performs the TypeScript build and Vite production build. `npm run typecheck` runs the project TypeScript build without bundling.

### Environment variables

| Variable | Used by | Purpose |
|---|---|---|
| `VITE_SUPABASE_URL` | Browser | Supabase project endpoint |
| `VITE_SUPABASE_ANON_KEY` | Browser | Public key; database access is restricted by RLS |
| `SUPABASE_URL` | Vercel serverless function | Project endpoint for public post metadata |
| `SUPABASE_ANON_KEY` | Vercel serverless function | Public key for the public post RPC |
| `PUBLIC_APP_URL` | Vercel serverless function | Canonical HTTPS site origin used in social metadata |

No service-role key, payment provider key, or payment gateway is used. Do not expose a Supabase service-role key in a `VITE_` variable.

## Supabase setup

1. Create a Supabase project and copy its URL and anon/publishable key to `.env`.
2. Install the Supabase CLI, log in, then run `supabase link --project-ref YOUR_PROJECT_ID`.
3. Apply the schema and seed data:

   ```powershell
   supabase db push
   ```

   The initial schema and follow-up migrations are in `supabase/migrations/`. They seed only platform-managed plans and categories; they do not invent businesses, posts or location records. The follow-up migrations limit new locations and business submissions to country → state → district, add an admin-only engagement-count RPC for the business directory, and add an optional mobile-app link to business profiles. If you previously pasted only the initial migration into SQL Editor, also run `202612120002_limit_locations_to_district.sql`, `202612120003_admin_business_post_metrics.sql`, and `202612120004_optional_business_app_links.sql`.
4. Configure Auth email confirmation and the local/deployed redirect URLs in Supabase Auth settings.
5. After assigning the first administrator, sign in and open `/admin`. Use **Location Management** to add verified locations in parent order: country → state → district. Location IDs—not typed location names—are used for discovery and matching. The existing migration provides the admin-only location policy and audit trigger; no location seed data is required.
6. Create the first admin only after the person has registered and verified the intended Auth email. In the Supabase SQL editor, review the matching account and run this as the trusted project owner:

   ```sql
   update public.profiles
   set role = 'admin'
   where id = (
     select id from auth.users where lower(email) = lower('admin@example.com')
   )
   and role in ('customer', 'business_owner');
   ```

   Confirm that exactly one intended profile was updated. Public signup metadata can request only `customer` or `business_owner`; it cannot create an administrator. The browser has no permission to update the profile role.
7. Enable the `pg_cron` extension if available in the project, then schedule expiry processing from the SQL editor:

   ```sql
   select cron.schedule(
     'nearli-expire-subscriptions',
     '15 1 * * *',
     $$select public.expire_subscriptions()$$
   );
   ```

   Run this once, check `cron.job` for the installed schedule, and monitor `cron.job_run_details`. The database still excludes expired subscriptions at query time even if a scheduled run is delayed.
8. Configure Storage policies from the migration. The marketing-post bucket is private; its object URLs become readable publicly only when the image belongs to an approved, currently published post. Owner uploads are confined to a folder named for their authenticated user ID.

## Workflow and security notes

- An account’s role is created by a database Auth trigger; customer and business-owner registration are allowed, admin assignment is a trusted SQL operation.
- RLS protects every application table. Payment receipt, request review, post publication and platform statistics use security-definer database functions that check the administrator profile on every call.
- Manual payment confirmation validates the exact selected plan price. A zero-payment promotion must be explicitly marked complimentary and include an audit reason. Payments are never collected in the app.
- A request cannot be published until it is approved and has a linked, active, manually confirmed subscription. Direct admin mutations are recorded in the audit log; workflow RPCs write specific audit entries.
- `discover_posts` performs subscription checks, expiry checks, category/location matching and plan ranking in Postgres. Elite posts can appear across locations; Premium posts require a matching selected location; Normal posts remain standard discovery. Feed data is paginated in the database.
- Likes have a unique `(post_id, user_id)` constraint. Impressions, views and shares are separate events; the RPC deduplicates repeated visitor events and does not accept a client-supplied count.
- Reports and analytics have database structures/policies. Owner analytics returns grouped counts only; it does not expose visitor identities.
- There is no comments schema, UI, or API. There is no online payment integration.

## Social previews

For Vercel deployment, set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `PUBLIC_APP_URL` in the project’s server-side environment configuration. `vercel.json` sends recognized social crawler requests for `/post/:slug` to `api/post-preview.ts`; the handler calls the public post RPC and returns per-post Open Graph and Twitter metadata. Published images are delivered through `api/post-image.ts`, which resolves the slug through the same public-post RPC and downloads the private storage object under its published-image RLS policy. Normal browser requests remain routed to the React app. During local development, the browser uses short-lived signed image URLs instead.

The Vercel metadata endpoint uses only the Supabase anon key and public read RPC. The post image must be reachable by the public storage policy after publication. Validate previews with each social network’s crawler after deploying a real domain.

## Deploy to Vercel

1. Import the project into Vercel and set the variables in `.env.example`.
2. Set the build command to `npm run build` and the output directory to `dist`.
3. Add the deployed domain to Supabase Auth’s allowed redirect URLs.
4. Apply migrations, load verified locations and complete the admin bootstrap before accepting business requests.
5. Verify `/`, `/explore`, `/post/:slug`, sign-in, RLS isolation, and crawler previews on the deployed domain.

## Current scope

Implemented: responsive discovery/home and pricing pages; dynamic category/location/search feed; customer/business-owner signup and login; validated image-backed promotion requests with optional website and mobile-app links; owner request dashboard and grouped event analytics; admin country/state/district location creation, searchable business directory with full shop/request/post/subscription/payment details and post engagement metrics, request review, manual payment confirmation, complimentary activation and gated publication; public post detail pages; unique likes; impression/view/share/contact event recording; notifications with Realtime refresh; database-backed ranking/RLS; storage policies; Vercel social metadata.

Still required before calling this production-complete: populate and maintain a verified country/state/district location dataset through the admin UI; business profile correction approval UI; report review/removal/suspension UI; renewal and complete subscription/payment history screens; admin and owner analytics coverage for all requested metrics/date ranges; location-aware map/geolocation UI; request edit/resubmission and draft saving; additional abuse controls and a full independent RLS/security test suite. Social-sharing cards use crawler-specific server rendering on Vercel and should be validated after deployment.

## No comments / no online checkout

There are no comment controls, tables, endpoints or counts. Normal/Premium/Elite plan amounts are seeded as ₹250/₹300/₹450 per 30 days. All payment collection is manual and outside the platform; the app records only administrator-confirmed payment details.
#   n e a r l i  
 