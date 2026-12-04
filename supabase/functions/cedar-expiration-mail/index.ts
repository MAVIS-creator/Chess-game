import { timingSafeEqual } from "node:crypto";
import { createClient } from "npm:@supabase/supabase-js@2.87.1";
import nodemailer from "npm:nodemailer@10.6.3";
import {deliverExpirationSmtp, expirationSmtpOptions} from "../_shared/expiration-smtp.mjs";
import {sendExpiryEmailBatch} from "../_shared/membership-mail.mjs";

Deno.serve(async (request) => {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  const expected = Deno.env.get("CEDAR_EXPIRATION_CRON_SECRET") || "";
  const supplied = request.headers.get("Authorization") || "";
  const encode = (text: string) => new TextEncoder().encode(text);
  const left = encode("Bearer " + expected);
  const right = encode(supplied);
  if (expected.length < 32 || left.length !== right.length || !timingSafeEqual(left, right)) {
    return new Response(null, { status: 401 });
  }

  const user = Deno.env.get("CEDAR_BREVO_SMTP_USER");
  const pass = Deno.env.get("CEDAR_BREVO_SMTP_PASSWORD");
  const from = Deno.env.get("CEDAR_MAIL_FROM");
  if (!user || !pass || !from) {
    return Response.json({ error: "SMTP mail configuration missing" }, { status: 503 });
  }
  const transport = nodemailer.createTransport(expirationSmtpOptions(user, pass));
  if (new URL(request.url).searchParams.get("verify") === "smtp") {
    try {
      await transport.verify();
      return Response.json({ smtpAuthenticated: true });
    } catch {
      return Response.json({ smtpAuthenticated: false }, { status: 503 });
    }
  }
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  try {
    return Response.json(await sendExpiryEmailBatch(db, from, (payload: Parameters<typeof deliverExpirationSmtp>[1]) => deliverExpirationSmtp(transport, payload)));
  } catch {
    return Response.json({ error: "Expiration mail queue unavailable" }, { status: 503 });
  }
});
