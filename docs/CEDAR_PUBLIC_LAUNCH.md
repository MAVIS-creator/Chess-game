# Cedar Chess public launch verification

The production origin is `https://chess.klyvex-studios.tech`. The Vite build emits 19 public pages with descriptive metadata, canonical URLs, an XML sitemap, social artwork and structured data. Educational pages use static HTML and a dedicated stylesheet. The signed-in app, protected API routes and ten-function architecture remain separate from these static pages. Branch builds disallow crawlers and send noindex headers. Login, signup, password recovery and signed-in modes have noindex headers.

Cookie preferences control optional Tag Manager. The production container is `GTM-KVN9TMF3`. It loads after opt-in on indexable public pages with clean URLs and sends a path-only Cedar page-view event. The hosted container still needs review for its configured tags, consent behaviour and downstream events. Account, coach, payment and private query routes are excluded from this integration.

## Webmaster verification

1. In Google Search Console, add the domain property `chess.klyvex-studios.tech` and copy the supplied DNS TXT record to the authoritative DNS provider. Complete ownership verification in Search Console.
2. In Bing Webmaster Tools, import the verified Search Console property or add the site and publish the supplied verification record. Complete ownership verification in Bing.
3. After the production release, submit `https://chess.klyvex-studios.tech/sitemap.xml` in each console. Use URL Inspection to verify the production home and a learning page. A successful inspection confirms eligibility and live crawlability. Search indexing is a separate outcome.

No webmaster verification value has been supplied. The public privacy, terms and cookie pages document application behaviour and should receive owner review before release.

## Auth email

The templates in `supabase/templates/` reference the production logo. Once `/cedar-email-logo.png` returns an unauthenticated PNG on the production domain, apply the three bodies in Supabase Authentication → Email Templates and verify delivery with an authorized test identity. Preserve existing SMTP and confirmation variables.

## Release gates

Keep PR 17 in preview while GitGuardian has an unresolved historical finding, signed-in owner and knowledge retrieval have no live evidence, and production database backup and restore validation remains open. Hosted provider and sandbox payment tests require scoped credentials. Commercial checkout and Expressive voice stay gated. Existing private Kokoro traffic stays on its current verified configuration until a faster, affordable configuration passes the same checks.

The saved GitGuardian report identifies incident 42435629 with two historical Generic Password occurrences. Commit `5c5fee8` flags `src/hub/hubHome.ts:75`, where the button label is “Account email & password”. Commit `bdff725` flags `src/hub/hubPersonal.ts:82`, where the button label is “Change login email or password”. Both lines bind an account-navigation callback. The current check omits incident details, so an authorized GitGuardian reviewer still needs to confirm that it points to the same incident and classify the matches. [GitGuardian incident](https://dashboard.gitguardian.com/workspace/748030/incidents/42435629)

Kokoro is the default neural backend when voice is enabled. Chatterbox requires explicit expressive mode and its own feature flag. Hosted activation still requires the voice ledger and private service identity.
