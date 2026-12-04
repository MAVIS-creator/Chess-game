# Cedar expiration mail over Brevo SMTP

Set the existing Brevo SMTP login as `CEDAR_BREVO_SMTP_USER`, its SMTP key as
`CEDAR_BREVO_SMTP_PASSWORD`, and the existing verified sender address as
`CEDAR_MAIL_FROM` in the Supabase Edge Function secrets. The worker connects to
`smtp-relay.brevo.com:465` using implicit TLS with certificate verification.
Supabase Auth keeps its own SMTP configuration.

Use the same random scheduler bearer secret as `CEDAR_EXPIRATION_CRON_SECRET`
in Edge Function secrets and `cedar_expiration_cron_secret` in Supabase Vault.
An authenticated POST to the function with `?verify=smtp` checks SMTP login
without reading the queue. Then verify delivery with a controlled expiration
notice for an approved recipient. Apply
`supabase/pending/cedar_expiration_edge_cron.sql` after delivery is confirmed.
The existing ten-minute publication job and 20% threshold are independent.

The worker retries one explicit temporary SMTP rejection. An ambiguous socket
failure is held for review because the server may already have accepted the
message. Check the Brevo delivery log before manually requeueing it.
