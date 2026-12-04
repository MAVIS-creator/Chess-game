const choice=(v,values)=>typeof v==="string"&&values.includes(v)?v:"";
const pieces=["p","n","b","r","q","k"];
export function sanitizeLearnerProfile(raw){
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;
 const learn=raw.learn===true,n=Number.isSafeInteger(raw.observations)?Math.max(0,Math.min(100000,raw.observations)):0;
 return {favoritePiece:choice(raw.favoritePiece,pieces),playStyle:choice(raw.playStyle,["attacking","positional","defensive","tactical","endgame"]),learningStyle:choice(raw.learningStyle,["examples","questions","try-first","step-by-step"]),observations:learn?n:0,observedPiece:learn&&n>=24?choice(raw.observedPiece,pieces):"",practiceFocus:learn?choice(raw.practiceFocus,["opening","middlegame","endgame"]):""};
}
export function personalizeKnowledgeQuery(query,profile){
 if(!query||!profile)return query;
 if(!/^(?:give me|show me|find me|let me try|suggest|recommend|i want)?\s*(?:a |an |some )?(?:puzzle|exercise|practice|training|example|lesson|challenge)s?[.!? ]*$/i.test(query.trim()))return query;
 const names={p:"pawn",n:"knight",b:"bishop",r:"rook",q:"queen",k:"king"};
 return [query,profile.practiceFocus,names[profile.favoritePiece||profile.observedPiece],profile.playStyle].filter(Boolean).join(" ").slice(0,500);
}
