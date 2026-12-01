# Cedar Stitch implementation — phase 1

Design reference: owner-approved updated Stitch export (69 HTML screens). Tokens: emerald #13795B, sapphire #176DA5, canvas #F5F8FA, surface #FFFFFF, text #183747, border #DCE6ED; Inter with system fallback, JetBrains Mono with local monospace fallback. Do not import Tailwind CDN or mock statistics.

This checkpoint scopes visual changes to existing menu forms and static public pages. Chess renderers, game rules, API routes, RAG, auth and payment logic remain intact. Adds a historical changelog, Features and Roadmap; no new functions. Credit loading UI gains a timeout and actionable error, not a claimed backend repair.

Next: recover and reconcile the seven owner-supplied voice files against main, verify account backend/migrations and owner Ultra, build shared responsive shell and coached match mode, add coordinates and autosave, adaptive teaching, connected accounts, complete training/library/admin pages, then signed-in and visual verification. Keep the $50 cumulative setup ceiling and $30 recurring target. No extra GPU deployment or commercial activation in this checkpoint.

Release validation: run existing npm build, browser QA for match form and changelog, and authenticated credit verification. No claims of production verification until actual evidence.

## Phase 2 — account diagnostics and private Ultra

Hosted read-only audit on 2026-12-01: one verified owner role; plans Advanced and Master disabled, Lite enabled; owner wallet not yet materialized (existing reserve RPC creates it lazily); zero provider rates; cost policy disabled; premium models disabled. No production SQL writes performed. Prepared `supabase/pending/cedar_owner_ultra.sql` from the hosted accounting definitions. Ultra maps only a verified owner to the existing Master limits, without activating public paid plans or bypassing any budget checks. The helper is service-only; role removal removes access. UI uses separate display tier. Pending isolated tests: non-owner denial, owner effective plan, revocation, disabled global policy, no rates, provider model availability, suspension, daily grants, voice routing, concurrency, rollback and production backup/restore. The pending SQL must not be automatically applied. No provider activation or paid calls yet.

Account Hub navigation groups, bounded requests, and explicit coaching-service status added. Actual backend HTTP and signed-in verification still outstanding. Recovered voice changes are not overwritten or considered merged; reconcile against this branch next.

## Phase 3 — board and replay checkpoint

Shared algebraic orientation and FEN-aware notation helpers. Existing flat board coordinates retained; Coach Arena gains file/rank labels, capture targets, last-move and check highlights; 3D uses pointer-transparent projected labels following camera, zoom and board flip. Existing coordinate visibility setting applies to normal 2D/3D play. Restore clickable SAN notation in normal replay without altering live clocks. Add deterministic orientation and notation assertions and fixture browser flip assertions. No chess artwork, legal move controller, engine or API changes. Full build, rendered 3D projection and interactive tests pending. Live coached AI game and promotion selection remain separate follow-up work.
