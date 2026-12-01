import { Chess } from "chess.js";
import { supabase } from "../auth/supabase";

export type ImportedCoachGame = {
  id:string;source:"chesscom"|"lichess"|"pgn";
  pgn:string;white_player:string|null;black_player:string|null;
  user_color:"white"|"black"|"unknown";created_at:string;
};

function playerColour(white:string,black:string,username:string):"white"|"black"|"unknown" {
  if (!username.trim()) return "unknown";
  if (white.toLowerCase()===username.toLowerCase()) return "white";
  if (black.toLowerCase()===username.toLowerCase()) return "black";
  return "unknown";
}
async function stableId(pgn:string):Promise<string> {
  const bytes=new TextEncoder().encode(pgn);
  const buffer=await crypto.subtle.digest("SHA-256",bytes);
  return [...new Uint8Array(buffer)].map(v=>v.toString(16).padStart(2,"0")).join("");
}

/** Only a completed game's legal PGN is persisted; no passwords or API keys. */
export async function saveImportedCoachGame(args:{
  userId:string;source:"chesscom"|"lichess"|"pgn";pgn:string;username:string;
}):Promise<boolean> {
  if (!supabase||args.pgn.length>100000) return false;
  let game:Chess;
  try {game=new Chess();game.loadPgn(args.pgn);}
  catch {return false;}
  const headers=game.getHeaders();
  if (!game.history().length || !["1-0","0-1","1/2-1/2"].includes(headers.Result)) return false;
  if(args.source!=="pgn"&&playerColour(String(headers.White||""),String(headers.Black||""),args.username)==="unknown")return false;
  const id=await stableId(args.pgn);
  const white=String(headers.White||"").slice(0,100);
  const black=String(headers.Black||"").slice(0,100);
  const sourceGameId="sha256-"+id;
  const {error}=await supabase.from("coach_games").upsert({
    user_id:args.userId,source:args.source,source_game_id:sourceGameId,
    white_player:white||null,black_player:black||null,
    user_color:playerColour(white,black,args.username),
    result:["1-0","0-1","1/2-1/2","*"].includes(headers.Result)?headers.Result:"*",
    pgn:args.pgn
  },{onConflict:"user_id,source,source_game_id",ignoreDuplicates:true});
  return !error;
}
export async function listImportedCoachGames(userId:string):Promise<ImportedCoachGame[]> {
  if (!supabase) return [];
  const {data,error}=await supabase.from("coach_games")
    .select("id,source,pgn,white_player,black_player,user_color,created_at")
    .eq("user_id",userId).order("created_at",{ascending:false}).limit(18);
  if (error) throw Error("Saved imports unavailable");
  return (data||[]) as ImportedCoachGame[];
}
