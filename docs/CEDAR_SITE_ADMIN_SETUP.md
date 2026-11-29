# Cedar Chess — site-wide administration deployment and operating guide

**Status (2026-11-29):** Implemented on draft PR #17, NOT merged or enabled for public paid operation. Existing Play, Coach Arena, and support share the same Supabase project. Do not deploy the full sitewide access check until the backend secrets are set and verified.

## Admin location and roles
- After sign-in, **Cedar Administration** appears in the Play menu for authorized staff. Direct URL: \`/?mode=admin\`. API verification, not hiding the link, controls access.
- **Owner:** whole platform, payments, wallet/plan gifts, AI models/limits, knowledge publishing, finance and security.
- **Moderator:** player inspection, site/Coach Arena suspension, match monitoring, support. Cannot gift balances or approve payments.
- **Support:** support inbox and non-sensitive overview only.
- Student support: \`/?mode=support\` even when the account is restricted; only the owner and authorized staff can see other users' support threads. Staff cannot browse private Coach Arena conversations through this admin panel.

## Secure initial owner bootstrap (one-time)
The database has **no seeded owner account yet**. We do not guess which Cedar account belongs to the owner.

1. In Supabase Auth dashboard, locate **the intended real Cedar owner account** and copy its immutable \`auth.users.id\` UUID.
2. In the **Supabase SQL Editor** (database owner context), replace the placeholder below with the verified ID:
   ~~~sql
   insert into public.coach_admin_roles (user_id, role)
   values ('OWNER_AUTH_USER_UUID', 'owner')
   on conflict(user_id) do update set role = excluded.role;
   ~~~
3. Sign in as that account. Confirm \`/api/cedar-admin-access\` responds \`allowed: true\`. An ordinary account must get \`allowed: false\`.
4. Do not provide a public "become admin" form, use emails in place of UUID role authority, or expose the service-role key to the browser.
5. Add moderators/support only after owner verification, using the same trusted SQL Editor with their verified Auth UUIDs.

## Required backend configuration
The \`api/_coachData.js\` backend requires \`SUPABASE_SERVICE_ROLE_KEY\` or \`SUPABASE_SECRET_KEY\` as a **server-only** secret. Configure \`VITE_SUPABASE_URL\` and \`VITE_SUPABASE_PUBLISHABLE_KEY\` for existing Cedar login, or \`SUPABASE_URL\` for server-only URL. Never use a service-role key in any \`VITE_*\` variable.

- \`CEDAR_ADMIN_CONFIG_WRITES_ENABLED=0\` is the default. It should remain off until owner access, payment product controls and spending limits are tested. Only when on may the owner change models, plans, checkout products, AI request ceilings and published knowledge through Admin.
- \`COACH_AI_ENABLED=0\` until tested rate limits, provider spending controls and live keys are set.
- \`COACH_MANUAL_PAYMENTS_ENABLED=0\` and \`COACH_MANUAL_PAYMENT_INSTRUCTIONS\` must be configured **together** to show manual checkout. Payment instructions must be approved bank details owned/controlled by the operator.
- \`COACH_BACHS_CHECKOUT_ENABLED=0\`, \`COACH_BACHS_LIVE_ENABLED=0\`, \`BACHS_API_KEY\`, \`BACHS_WEBHOOK_SECRET\`, \`COACH_PUBLIC_ORIGIN\` require a separate Bachs sandbox → live verification process. Never accept a browser redirect as payment proof.
- Paid Advanced/Master plans are **disabled**, and the database currently has no enabled checkout products.

## Manual transfer fallback when Bachs is unavailable
1. Owner configures permitted plans and credit packs in **Admin > Plans & limits** after enabling controlled configuration writes. Use kobo as the price unit, e.g. ₦500 = 50000 kobo.
2. Configure a verified bank-receiving account in the server-side manual payment instructions. Only then enable manual payments.
3. Student sees **Manual transfer > Request review** in Coach Arena, supplies a bank reference; the transaction is created as **pending**, with **no credit granted**.
4. Owner opens **Admin > Payments & credits**. Click **Approve** or **Reject** after independent checking of bank records. Enter a meaningful verification/rejection explanation.
5. The \`cedar_review_manual_payment\` SQL function checks owner role and locks the payment, then **atomically updates status, grants the product exactly once, and logs the decision**. Rejections never credit an account. Retry can resume an already approved but unfulfilled entry.
6. Student sees **Awaiting admin review / Approved · credited / Rejected** in **My payment requests** and can click Refresh or Contact Cedar support. Never treat a receipt screenshot or entered reference as proof by itself.

## Whole-site monitoring
Sections: Overview, Players, Matches, AI & usage, Plans & limits, Payments & credits, Support inbox, Chess knowledge, Security, Audit history. Operations are role-filtered and verified on every server request.

- Site restriction: blocks authenticated Cedar endpoints and RLS-guarded match data. Coach-only restriction blocks Coach Arena services. Both can be time-limited, reasoned, and revoked. This is access control for the hosted service, **not an impossible promise to prevent running a downloaded/offline chess client**.
- Expiring credit gifts are tracked separately from regular wallet credits and spent earliest-expiry-first; failed AI calls refund valid gifts or restore equivalent regular credits if the gift expired during processing.
- Plan gifts include start/end timestamps. Only enabled plans may be gifted; Advanced and Master are intentionally not for sale at launch.
- Usage counters are requests, tokens and voice seconds. **The built-in global request ceiling is NOT a monetary spending cap**. Configure real provider-side billing limits and benchmark voice models before enabling paid inference.

## Tests and remaining release gates
- The branch's \`npm run build\` runs chess regression tests plus strict TypeScript checks.
- SQL permission tests verified that anonymous/authenticated users cannot mutate staff, suspension, ledger, wallet, or payment tables or execute privileged mutation functions.
- No production money has been charged or manually approved during this build. Validate sandbox payment/webhook, two-user isolation, Bachs outage fallback, duplicate webhook/review idempotency, trial suspensions, private support threads and mobile QA before merging.
- Assign the owner UUID and configure server-only secrets first. Do not merge the app-level fail-closed site-access check if production environment lacks the requisite Supabase backend configuration.

## Repository scope
Main game remains Cedar Chess; Coach Arena is optional. Site-wide administration is a private third area, not a public dashboard or a rebrand. Follow PR #17 and use this guide to minimize repeated investigation during any Codex handoff.
