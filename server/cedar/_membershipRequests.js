export const prefix="[Membership request] ";
export const pattern="[Membership request]%";
export const membershipSubject=s=>typeof s==="string"&&s.toLowerCase().startsWith("[membership request]");
export const directCheckoutEnabled=()=>process.env.COACH_PAYMENT_MODE==="direct";
const options=Object.freeze({advanced_daily:"Cedar Advanced · 24 hours",advanced_weekly:"Cedar Advanced · 7 days",master_daily:"Cedar Master · 24 hours",master_weekly:"Cedar Master · 7 days"});
export const planName=k=>typeof k==="string"&&Object.hasOwn(options,k)?options[k]:null;
export const mayRead=(t,u,r)=>t.user_id===u||r==="owner"||(!membershipSubject(t.subject)&&["support","moderator"].includes(r));
export const alertPayload=(email,from)=>({sender:{name:"Cedar Chess",email:from},to:[{email}],subject:"Cedar Chess — private membership enquiry",textContent:"A player sent a private membership message. Open Admin > Support inbox > Membership requests. https://chess.klyvex-studios.tech/admin",htmlContent:'<p>A player sent a private membership message.</p><p><a href="https://chess.klyvex-studios.tech/admin">Open Cedar Admin</a> and select Membership requests.</p>'});
export async function alertOwner(db,fetcher=fetch){
 if(process.env.CEDAR_TRANSACTIONAL_EMAIL_ENABLED!=="1"||!process.env.CEDAR_BREVO_API_KEY||!process.env.CEDAR_MAIL_FROM)return "not_configured";
 try{
  const {data:owners,error}=await db.from("coach_admin_roles").select("user_id").eq("role","owner").limit(2);
  if(error||owners?.length!==1)return "owner_unavailable";
  const {data,error:authError}=await db.auth.admin.getUserById(owners[0].user_id);
  if(authError||!data?.user?.email||!data.user.email_confirmed_at)return "owner_unavailable";
  const response=await fetcher("https://api.brevo.com/v3/smtp/email",{method:"POST",headers:{"api-key":process.env.CEDAR_BREVO_API_KEY,"content-type":"application/json"},body:JSON.stringify(alertPayload(data.user.email,process.env.CEDAR_MAIL_FROM)),signal:AbortSignal.timeout(5000)});
  return response.ok?"accepted":"provider_unavailable";
 }catch{return "needs_review";}
}
