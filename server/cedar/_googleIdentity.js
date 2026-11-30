import { GoogleAuth,Impersonated } from 'google-auth-library';
// Owner-approved ADC/WIF only. Supabase JWT is NEVER a Cloud Run IAM token.
export async function privateCloudHeaders(audience,{auth=new GoogleAuth(),makeImpersonated=options=>new Impersonated(options)}={}){
 const url=new URL(audience);
 if(url.protocol!=='https:'||!url.hostname.endsWith('.run.app')||url.pathname!=='/'||url.username||url.password)throw Error('Private Cloud Run URL required');
 const source=await auth.getClient();let provider=source;
 if(typeof source.fetchIdToken!=='function'){
  // External-account WIF clients issue access tokens, not ID tokens directly.
  // Explicit service-account impersonation needs the separately granted narrow
  // iam.serviceAccounts.getOpenIdToken permission. No key-file fallback.
  const target=process.env.CEDAR_VOICE_INVOKER_SERVICE_ACCOUNT;
  if(!/^[a-zA-Z0-9._-]+@[a-zA-Z0-9-]+\.iam\.gserviceaccount\.com$/.test(target||''))throw Error('Approved voice invoker identity required');
  provider=makeImpersonated({sourceClient:source,targetPrincipal:target,targetScopes:['https://www.googleapis.com/auth/cloud-platform'],lifetime:300});
 }
 const token=await provider.fetchIdToken(url.origin,{includeEmail:true});
 if(typeof token!=='string'||!token)throw Error('Private identity unavailable');
 return {Authorization:'Bearer '+token};
}
