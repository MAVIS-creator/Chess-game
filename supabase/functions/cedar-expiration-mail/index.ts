import { timingSafeEqual } from "node:crypto";
import { createClient } from "npm:@supabase/supabase-js@2.87.1";
import nodemailer from "npm:nodemailer@10.6.3";
import {deliverExpirationSmtp, expirationSmtpOptions} from "../_shared/expiration-smtp.mjs";
import {sendMembershipEmailBatch} from "../_shared/membership-mail.mjs";

Deno.serve(async (request) => {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  const expected = Deno.env.get("CEDAR_EXPIRATION_CRON_SECRET") || "";
  const supplied = request.headers.get("Authorization") || "";
  const encode = (text: string) => new TextEncoder().encode(text);
  const left = encode("Bearer " + expected);
  const right = encode(supplied);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const oldAuthorized=expected.length>=32&&left.length===right.length&&timingSafeEqual(left,right);
  if(!oldAuthorized){
    const token=/^Bearer ([a-f0-9]{64})$/.exec(supplied)?.[1];
    if(!token)return new Response(null,{status:401});
    const {data,error}=await db.rpc("cedar_verify_mail_worker",{p_token:token});
    if(error||data!==true)return new Response(null,{status:401});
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
  let body;
  try{body=await request.json();}catch{return Response.json({error:"Invalid request"},{status:400});}
  if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).some(key=>key!=="notificationId"))return Response.json({error:"Invalid request"},{status:400});
  const id=body.notificationId??null;
  if(id!==null&&(typeof id!=="string"||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)))return Response.json({error:"Invalid notification"},{status:400});
  try {await transport.verify();}
  catch{return Response.json({error:"SMTP authentication or connection failed"},{status:503});}
  try {
    return Response.json(await sendMembershipEmailBatch(db,from,(payload: Parameters<typeof deliverExpirationSmtp>[1])=>deliverExpirationSmtp(transport,payload),id));
  }catch{return Response.json({error:"Membership mail queue unavailable"},{status:503});}
});
