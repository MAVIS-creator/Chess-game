import { GoogleAuth,Impersonated } from 'google-auth-library';
// Owner-approved ADC/WIF only. Supabase JWT is NEVER a Cloud Run IAM token.
export async function vercelAccessToken(assertion, fetcher = fetch) {
 const provider = process.env.CEDAR_VOICE_WIF_AUDIENCE;
 if (!/^\/\/iam\.googleapis\.com\/projects\/\d+\/locations\/global\/workloadIdentityPools\/[a-z0-9-]+\/providers\/[a-z0-9-]+$/.test(provider || '') ||
     typeof assertion !== 'string' || assertion.length > 16384 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(assertion)) {
  throw Error('Approved Vercel voice identity required');
 }
 const exchanged = await fetcher('https://sts.googleapis.com/v1/token', {
  method: 'POST', signal: AbortSignal.timeout(5000),
  body: new URLSearchParams({
   audience: provider,
   grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
   requested_token_type: 'urn:ietf:params:oauth:token-type:access_token',
   subject_token_type: 'urn:ietf:params:oauth:token-type:jwt',
   subject_token: assertion,
   scope: 'https://www.googleapis.com/auth/cloud-platform'
  })
 });
 if (!exchanged.ok) throw Error('Vercel federation rejected');
 const {access_token: token} = await exchanged.json();
 if (typeof token !== 'string' || !token) throw Error('Federated access token unavailable');
 return token;
}

async function vercelIdentity(audience, assertion, fetcher) {
 const account = process.env.CEDAR_VOICE_INVOKER_SERVICE_ACCOUNT;
 if (!/^[a-zA-Z0-9._-]+@[a-zA-Z0-9-]+\.iam\.gserviceaccount\.com$/.test(account || '')) {
  throw Error('Approved Vercel voice identity required');
 }
 const token = await vercelAccessToken(assertion, fetcher);
 const issued = await fetcher('https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/' +
  encodeURIComponent(account) + ':generateIdToken', {
  method: 'POST', signal: AbortSignal.timeout(5000),
  headers: {'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'},
  body: JSON.stringify({audience, includeEmail: true})
 });
 if (!issued.ok) throw Error('Voice identity impersonation rejected');
 const result = await issued.json();
 if (typeof result.token !== 'string' || !result.token) throw Error('Private identity unavailable');
 return {Authorization: 'Bearer ' + result.token};
}

export async function privateCloudHeaders(audience,{
 auth=new GoogleAuth(),makeImpersonated=options=>new Impersonated(options),
 oidcToken,fetcher=fetch
}={}){
 const url=new URL(audience);
 if(url.protocol!=='https:'||!url.hostname.endsWith('.run.app')||url.pathname!=='/'||url.username||url.password)throw Error('Private Cloud Run URL required');
 if(process.env.CEDAR_VOICE_WIF_AUDIENCE)return vercelIdentity(url.origin, oidcToken, fetcher);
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
