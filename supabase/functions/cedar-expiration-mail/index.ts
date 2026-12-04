import { timingSafeEqual } from "node:crypto";
import { createClient } from "npm:@supabase/supabase-js@2.87.1";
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

  const env = {
    CEDAR_BREVO_API_KEY: Deno.env.get("CEDAR_BREVO_API_KEY"),
    CEDAR_MAIL_FROM: Deno.env.get("CEDAR_MAIL_FROM"),
  };
  if (!env.CEDAR_BREVO_API_KEY || !env.CEDAR_MAIL_FROM) {
    return Response.json({ error: "Transactional mail configuration missing" }, { status: 503 });
  }
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  try {
    return Response.json(await sendExpiryEmailBatch(db, env));
  } catch {
    return Response.json({ error: "Expiration mail queue unavailable" }, { status: 503 });
  }
});
