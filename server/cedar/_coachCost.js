// Service-role RPCs are the authority. No process-local monetary counters.
export const MODEL_ALLOWLIST = Object.freeze({
  'cedar-lite': ['groq','openai/gpt-oss-20b'],
  // Flash/Vertex remains off until credit eligibility and a supported model
  // are separately verified. No billable conversational route is permitted.
  'cedar-deep': ['groq','openai/gpt-oss-120b'],
  'cedar-master': ['openrouter','openrouter/free']
});
export function permittedModel(row) {
  const expected=MODEL_ALLOWLIST[row?.model_key];
  return Boolean(row?.enabled && expected && expected[0]===row.provider && expected[1]===row.provider_model);
}
export async function beginOperation(db,user,key,model,kind,bounds={}) {
  const {data,error}=await db.rpc('coach_begin_operation',{
    p_user:user,p_key:key,p_model:model,p_kind:kind,
    p_input_bound:bounds.inputTokens||0,p_output_bound:bounds.outputTokens||0,
    p_seconds_bound:bounds.seconds||0
  });
  if(error || !data?.allowed) throw Error(error?'accounting_unavailable':data?.reason||'budget_denied');
  return data;
}
export async function settleOperation(db,id,usage={}) {
  const {data,error}=await db.rpc('coach_finish_operation',{
    p_id:id,p_outcome:usage.outcome||'uncertain',p_input:usage.inputTokens??null,
    p_output:usage.outputTokens??null,p_seconds:usage.seconds??null,p_audio_seconds:usage.audioSeconds??0
  });
  if(error||data?.settled!==true)throw Error('settlement_pending');
  return data;
}
// UTF-8 byte count is a conservative tokenizer-independent input bound. JSON
// includes system instructions, FEN, dialogue, RAG and source metadata.
export function inputBound(system,context){return Buffer.byteLength(system+JSON.stringify(context),'utf8')+256;}
