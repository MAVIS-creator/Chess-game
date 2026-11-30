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
5. After the first owner is verified, open **Admin > Staff access** to grant an existing Cedar account the `moderator` or `support` role, or revoke an existing role. These actions are separately checked in SQL, audited, and cannot grant another `owner` role. Public registration never authorizes staff.

## Staff login and new public account pages
- The direct staff login URL is `/?mode=admin`; unauthenticated visitors see **Cedar staff access** and the normal secure Cedar login form. This route does **not** offer public administrator signup.
- Existing users can register using the normal Cedar signup page, but remain ordinary players until the owner grants them a staff role from the **Staff access** page.
- The new player dashboard is `/?mode=hub`, with `?tab=billing`, `?tab=progress`, `?tab=library`, `?tab=notifications`, `?tab=rewards`, `?tab=privacy`, and `?tab=help` as supported tabs.
- Staff sign-in verifies the user session, active site restrictions, and a database-owned staff role; all sensitive actions enforce the same role server-side.
- White, green and blue design overrides are scoped to Cedar's public, Account Hub, Coach Arena, Admin and Support pages. The Play board remains visually unchanged.

## Required backend configuration
The \`server/cedar/_coachData.js\` backend requires \`SUPABASE_SERVICE_ROLE_KEY\` or \`SUPABASE_SECRET_KEY\` as a **server-only** secret. Configure \`VITE_SUPABASE_URL\` and \`VITE_SUPABASE_PUBLISHABLE_KEY\` for existing Cedar login, or \`SUPABASE_URL\` for server-only URL. Never use a service-role key in any \`VITE_*\` variable.

- \`CEDAR_ADMIN_CONFIG_WRITES_ENABLED=0\` is the default. It should remain off until owner access, payment product controls and spending limits are tested. Only when on may the owner change models, plans, checkout products, AI request ceilings and published knowledge through Admin.
- \`COACH_AI_ENABLED=0\` until tested rate limits, provider spending controls and live keys are set.
- \`COACH_MANUAL_PAYMENTS_ENABLED=0\` stays off until the owner has configured the receiving bank name, account holder, 10-digit account number and optional note under **Admin > Payments & credits > Receiving bank account**, with **Enabled** selected. The customer page only displays these fields after both the owner setting and the deployment switch are on. Do not enter or commit any real bank account in the repository. \`COACH_MANUAL_PAYMENT_INSTRUCTIONS\` is a legacy optional fallback and is not required.
- \`COACH_BACHS_CHECKOUT_ENABLED=0\`, \`COACH_BACHS_LIVE_ENABLED=0\`, \`BACHS_API_KEY\`, \`BACHS_WEBHOOK_SECRET\`, \`COACH_PUBLIC_ORIGIN\` require a separate Bachs sandbox → live verification process. Never accept a browser redirect as payment proof.
- Paid Advanced/Master plans are **disabled**, and the database currently has no enabled checkout products.

## Manual transfer fallback when Bachs is unavailable
1. Owner configures permitted plans and credit packs in **Admin > Plans & limits** after enabling controlled configuration writes. Use kobo as the price unit, e.g. ₦500 = 50000 kobo.
2. Under **Admin > Payments & credits**, enter the real **Bank name**, **Account holder**, and **10-digit account number**. Save with a meaningful audit reason, then choose **Enabled**. Keep the server-side \`COACH_MANUAL_PAYMENTS_ENABLED=0\` until the bank recipient has been manually checked; switch it to \`1\` only for approved live manual payments.
3. Student sees the configured bank name, account holder, 10-digit account number and a **Copy account number** button before transferring. They then select the priced credit/pass product and submit the bank reference. The transaction remains **pending**, with **no credit granted**.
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

## Bank recipient verification and limitations
- The bank settings record is initially empty and disabled. This change does not insert, invent or verify an actual destination account number.
- Only an owner using a service-role-gated API can save it. The `cedar_set_manual_bank_details` database function validates the 10-digit NUBAN-style number, checks the owner role, and records an audit entry in one transaction.
- Validation of a 10-digit number does **not** prove the account is owned by the intended business. Check the bank name, recipient name and ownership independently before enabling transfers.
- A failed bank configuration or disabled deployment flag prevents manual payment requests. On the customer side, the banking card is only displayed when both checks pass.
