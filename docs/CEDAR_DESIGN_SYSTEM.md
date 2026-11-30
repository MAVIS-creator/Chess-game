# Cedar Chess — unified UI design rules and route map

**Feature branch:** \`feature/cedar-coach-classroom\` (PR #17).  
**Scope:** all public pages, signed-in home, the Play HUD, Coach Arena, player Account Hub, Support, and the role-gated Admin centre.

## Visual identity

Cedar should resemble a focused, premium chess-learning product—not an arbitrary admin dashboard, a black-and-gold sci-fi theme, or a website that is only about an AI chatbot.

| Token | Use | Reference |
| --- | --- | --- |
| Paper | Primary page backgrounds, cards | \`#FFFFFF\`, \`#F4F9FC\` |
| Cedar green | Primary CTA, selected tab, success | \`#127D55\`, \`#16865C\` |
| Cedar blue | Secondary CTA, links, navigation | \`#1768AB\`, \`#EAF4FB\` |
| Deep ink | Headings, body text | \`#153F57\`, \`#547587\` |
| Borders | Inputs, panels and separation | \`#D8E7EE\` |
| Danger | Suspensions, rejection, delete | \`#A73444\` |

Typography is primarily system sans/Inter, with generous line-height, clear hierarchy, short copy and realistic data. Use rounded panels (10–20px), subtle shadows, **one green primary CTA**, and blue secondary links.

## Navigation and feature boundaries

- **\`/\`**: public homepage for unsigned visitors; signed-in Play/quick access area for authenticated players.
- **\`/login\`**, **\`/signup\`**: separate, purpose-built public authentication pages.
- **\`/forgot-password\`**: password recovery route.
- **\`/?mode=hub&tab=overview\`**: user dashboard, the centre of the account feature set.
- Hub tabs: \`overview\`, \`billing\`, \`progress\`, \`library\`, \`notifications\`, \`rewards\`, \`privacy\`, \`help\`.
- **\`/?mode=coach-arena\`**: optional enhanced coaching, PGN/Chess.com/Lichess imports, saved conversation controls and browser voice.
- **\`/?mode=support\`**: private customer support and appeals, including from restricted accounts.
- **\`/?mode=admin\`**: verified staff-only operations centre; public registration never grants a role.

The chessboard is the main experience. Normal Play is not gated behind an AI-coach subscription. The homepage preview and signed-in home preview reuse original Cedar flat SVG pieces from \`src/render/flatPieceArtwork.ts\`; the full existing game chooses 3D desktop / 2D mobile automatically.

## Implementation map

- \`src/public/PublicPages.ts\`, \`src/public/public.css\`: public marketing, login, signup and real chess preview.
- \`src/cedarTheme.css\`: common signed-in home, legacy account/recovery form styling and Play HUD accents (gameplay squares and piece meshes untouched).
- \`src/hub/CedarHub.ts\`, \`hubHome.ts\`, \`hubLearning.ts\`, \`hubPersonal.ts\`, \`cedarHub.css\`: responsive personal account pages.
- \`src/coach/coach.css\`: white/green/blue Coach Arena and compact drawers, including voice/import/payment subpanels.
- \`src/admin/cedarAdmin.css\`: restricted administration UI.
- \`src/support/cedarSupport.css\`: private customer support interface.
- \`server/cedar/cedar-hub.js\`, \`api/cedar-admin.js\`, \`api/coach-admin-payments.js\`: authenticated server-side data/actions.

The previous floating landing-piece menu enhancer is not loaded by \`index.html\` for the redesigned pages. Do not re-enable it without redesigning its navigation semantics.

## Mobile and accessibility

- Responsive navigation changes from desktop top links/sidebars to scrollable horizontal navigation on narrow devices.
- Two-column panels stack on phones; no account form, board, or transaction row should overflow the viewport.
- Minimum practical tap target about 40px; labelled form controls, \`role=status\` messages, keyboard focus outlines, logical focus order.
- Use true states: disabled provider, pending payment, unverified rewards, no saved game, restricted account and password recovery.
- Respect \`prefers-reduced-motion\`; avoid auto-playing audio and do not turn a chessboard into a video.
- Contrast check on green CTAs, blue secondary actions, supporting text and warning colors.

## Security and release controls

- Staff use the **existing Supabase player login**, then an owner/moderator/support role assigned by trusted administration. Do not create public “Admin sign up” controls or authorize by client-side URLs.
- API calls check the user JWT, restriction status and role. Review \`docs/CEDAR_SITE_ADMIN_SETUP.md\` before going live.
- Bank name, account holder and 10-digit account number are owner-managed and shown only after the bank settings **and** server manual-payment flag are enabled. No real account details or payment confirmation are hardcoded.
- Ad rewards and premium voice are unavailable until verified, even if their UI appears. The platform must not invent Elo ratings or AI usage results.

## Final QA still required

GitHub build/TypeScript/chess regression checks passing is **not** a browser visual QA certificate or an end-to-end payments test. Before merging, manually test desktop and Android widths ~360/390/430/768/1280px, login/signup/recovery, scroll behavior, all Hub tabs, game clocks/board overlays, role-denied Admin, support replies, Stripe-equivalent Bachs sandbox and manual transfer approval. Confirm preview deployment access and real Supabase test accounts separately.
