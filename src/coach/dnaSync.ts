import {supabase} from "../auth/supabase";
import {cleanLearnerPreferences,readLearner} from "./coachLearner";
const keyFor=(id:string)=>"cedar:learner:v1:"+id;
export async function cloudDna(id:string){
 if(!supabase)throw Error("Cloud unavailable");
 const {data,error}=await supabase.from("cedar_dna_sync").select("revision,snapshot,updated_at").eq("user_id",id).maybeSingle();
 if(error)throw Error("Cloud profile unavailable");return data;
}
export async function uploadDna(id:string,revision:number|null){
 if(!supabase)throw Error("Cloud unavailable");
 const raw=JSON.parse(localStorage.getItem(keyFor(id))||"null");
 if(!cleanLearnerPreferences(raw?.preferences).learn)throw Error("Enable personal learning first");
 const payload={preferences:raw.preferences,stats:raw.stats,reviewedGameIds:Array.isArray(raw.reviewedGameIds)?raw.reviewedGameIds.filter((x:unknown)=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x)).slice(0,1000):[]};
 const q=revision===null?supabase.from("cedar_dna_sync").insert({user_id:id,snapshot:payload}):supabase.from("cedar_dna_sync").update({snapshot:payload,revision:revision+1,updated_at:new Date().toISOString()}).eq("user_id",id).eq("revision",revision);
 const {data,error}=await q.select("revision").maybeSingle();if(error||!data)throw Error("Profile changed on another device. Reload or restore the cloud profile before uploading.");
 return data.revision as number;
}
export async function restoreDna(id:string){
 const row=await cloudDna(id);if(!row)throw Error("No cloud profile has been saved");
 const raw=row.snapshot;if(!cleanLearnerPreferences(raw?.preferences).learn)throw Error("Invalid cloud profile");
 const key=keyFor(id),previous=localStorage.getItem(key);
 try{localStorage.setItem(key,JSON.stringify(raw));const clean=readLearner(id);const reviewedGameIds=Array.isArray(raw.reviewedGameIds)?raw.reviewedGameIds.filter((x:unknown)=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x)).slice(0,1000):[];
 localStorage.setItem(key,JSON.stringify({...clean,reviewedGameIds}));return {revision:row.revision as number,...clean};}
 catch(e){if(previous===null)localStorage.removeItem(key);else localStorage.setItem(key,previous);throw e;}
}
export async function deleteCloudDna(id:string){if(!supabase)throw Error("Cloud unavailable");const {error}=await supabase.from("cedar_dna_sync").delete().eq("user_id",id);if(error)throw Error("Could not delete cloud copy");}
