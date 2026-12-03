const verifiedCue = /\[(?:laugh|chuckle)\]/i;
const vocalCues = /\[(?:laugh|chuckle|sigh|gasp|cough|groan|sniff|clear[ _]throat|shush|advertisement|angry|crying|dramatic|fear|happy|narration|sarcastic|surprised|whispering)\]/gi;

const kokoro = Object.freeze({
  key: 'cedar-kokoro', model: 'hexgrad/Kokoro-82M',
  revision: 'f3ff3571791e39611d31c381e3a41a3af07b4987',
  enabled: 'COACH_PRIVATE_CPU_ENABLED', url: 'COACH_KOKORO_VOICE_URL'
});
const chatterbox = Object.freeze({
  key: 'cedar-chatterbox', model: 'ResembleAI/chatterbox-turbo',
  revision: '749d1c1a46eb10492095d68fbcf55691ccf137cd',
  enabled: 'COACH_PRIVATE_GPU_ENABLED', url: 'COACH_VOICE_URL'
});

// The gateway always supplies a server-verified tier and verified rate set.
// No user-provided plan, upstream URL, or model ID is trusted.
export function voiceRoutes(env=process.env,{tier,rates,preference='auto', text}={}){
  if(env.COACH_NEURAL_VOICE_ENABLED!=='1'||preference==='browser')return [];
  if(tier!==undefined&&!['advanced','master','ultra'].includes(tier))return [];
  const premium=tier==='master'||tier==='ultra';
  const routes={natural:kokoro,expressive:chatterbox};
  const policy=env.COACH_NEURAL_VOICE_MODE||'natural';
  const express=preference==='expressive'||text===undefined||verifiedCue.test(text);
  if(policy==='by-plan'&&!express)preference='natural';
  const modes=policy==='by-plan'?(preference==='natural'?['natural']:premium?['expressive','natural']:['natural']):[policy];
  return modes.flatMap(mode=>{
    if(mode==='expressive'&&((tier!==undefined&&!premium)||preference==='natural'))return [];
    const route=Object.hasOwn(routes,mode)&&routes[mode];
    if(!route||env[route.enabled]!=='1'||!env[route.url]||(rates&&!rates.has(route.key)))return [];
    try{
      const url=new URL(env[route.url]);
      if(url.protocol!=='https:'||url.username||url.password)return [];
      return [{...route,mode,target:url.origin}];
    }catch{return [];}
  });
}
export function voiceRoute(env=process.env,options={}){return voiceRoutes(env,options)[0]||null;}

// Keep cues intentionally sparse. Mood comes from language/prosody, not invented tokens.
export function voiceText(text,mode){
  let hasCue = false;
  return text.replace(vocalCues, cue => {
    if (mode !== 'expressive' || hasCue || !verifiedCue.test(cue)) return '';
    hasCue = true;
    return cue.toLowerCase();
  }).replace(/ {2,}/g, ' ').trim();
}
