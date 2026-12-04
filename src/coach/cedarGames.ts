import { Chess } from "chess.js";
import { supabase } from "../auth/supabase";
import type { PieceColor } from "../game/types";

export type CedarArchivedGame = {
  id: string;
  pgn: string;
  difficulty: string;
  player_color: "white" | "black";
  human_result: "win" | "loss" | "draw";
  move_count: number;
  created_at: string;
  status_text: string;
};

const safeTag = (s: string) => s.slice(0, 65).replace(/["\\\r\n]/g, "");
const PGN_START = "[Event \"Cedar Chess vs AI\"]";

export function completedCedarPgn(pgn:string,playerName:string,playerColor:PieceColor,humanResult:"win"|"loss"|"draw",difficulty:string){
 const game=new Chess();game.loadPgn(pgn);const white=playerColor==="white"?playerName:"Cedar AI",black=playerColor==="black"?playerName:"Cedar AI";
 const result=humanResult==="draw"?"1/2-1/2":(humanResult==="win")===(playerColor==="white")?"1-0":"0-1";
 game.setHeader("Event","Cedar Chess vs AI");game.setHeader("White",safeTag(white));game.setHeader("Black",safeTag(black));game.setHeader("Result",result);game.setHeader("CedarDifficulty",safeTag(difficulty));return game.pgn();
}
/** Archive one FINISHED game. A persistent per-game UUID makes retries idempotent. */
export async function archiveCedarGame(args: {
  playerId: string; playerName: string; gameKey: string;
  pgn: string; playerColor: PieceColor; difficulty: string;
  humanResult: "win" | "loss" | "draw"; moveCount: number; statusText: string;
}): Promise<boolean> {
  if (!supabase || !args.pgn || args.moveCount < 1) return false;
  let replay: Chess;
  try { replay = new Chess(); replay.loadPgn(args.pgn); }
  catch { return false; }
  if (replay.history().length !== args.moveCount) return false;
  const white = args.playerColor === "white" ? args.playerName : "Cedar AI";
  const black = args.playerColor === "black" ? args.playerName : "Cedar AI";
  const result = args.humanResult === "draw" ? "1/2-1/2"
    : args.humanResult === "win" ? (args.playerColor === "white" ? "1-0" : "0-1")
    : (args.playerColor === "white" ? "0-1" : "1-0");
  const taggedPgn = [
    PGN_START, `[White "${safeTag(white)}"]`, `[Black "${safeTag(black)}"]`,
    `[Result "${result}"]`, `[CedarDifficulty "${safeTag(args.difficulty)}"]`,
    "", args.pgn.trim()
  ].join("\n");
  try {
    const { error } = await supabase.from("cedar_coach_game_archive").upsert({
      user_id: args.playerId, game_key: args.gameKey, source: "cedar_play",
      pgn: taggedPgn, player_color: args.playerColor, difficulty: args.difficulty,
      human_result: args.humanResult, move_count: args.moveCount,
      status_text: args.statusText.slice(0, 400)
    }, { onConflict: "user_id,game_key", ignoreDuplicates: true });
    if (error) { console.warn("Cedar game archive unavailable:", error.message); return false; }
    return true;
  } catch { return false; }
}

export async function listCedarGames(playerId: string, limit = 12): Promise<CedarArchivedGame[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from("cedar_coach_game_archive")
    .select("id,pgn,difficulty,player_color,human_result,move_count,created_at,status_text")
    .eq("user_id", playerId)
    .order("created_at", { ascending: false })
    .limit(Math.max(1, Math.min(30, limit)));
  if (error) throw new Error("Could not load previous Cedar games.");
  return (data || []) as CedarArchivedGame[];
}
