// Published Lite rates + explicit workload assumptions; NOT measured provider bills.
import fs from 'node:fs/promises';
const rate=JSON.parse(await fs.readFile(new URL('../docs/CEDAR_PROVIDER_RATE_SNAPSHOT.json',import.meta.url)));
const r=rate['cedar-lite'];const per=(input)=>((input*r.input_microusd_per_million_tokens+240*r.output_microusd_per_million_tokens)/1e12);
const scenarios=[10,50,200,300].map(users=>{const calls=users*8*30;return {users,uncappedLiteCalls:calls,publishedRateTypicalUSD: +(calls*per(2000)).toFixed(4),publishedRateEnvelopeUSD:+(calls*per(16000)).toFixed(4),existingGlobalMonthlyCalls:Math.min(calls,750),globalCapTypicalUSD:+(Math.min(calls,750)*per(2000)).toFixed(4),globalCapEnvelopeUSD:+(Math.min(calls,750)*per(16000)).toFixed(4)};});
console.log(JSON.stringify({assumptions:{days:30,liteMessagesPerDay:8,typicalInputTokens:2000,envelopeInputTokens:16000,maxOutputTokens:240,cachedDiscount:0,otherInfrastructureFees:'UNKNOWN_NOT_INCLUDED'},scenarios},null,2));
