import { Chess } from "chess.js";
import { supabase } from "../auth/supabase";
import type { SavedCoachChat, CoachMessage } from "./coachHistory";
import { reviewHeaders } from "./coachReview";

type ConversationRow = {
  id: string; title: string; updated_at: string; initial_fen: string | null;
  game_title: string; replay_moves: unknown; replay_ply: number; pgn?:string;
};
type MessageRow = {
  conversation_id: string; message_seq: number | null;
  role: "student" | "coach"; content: string;
};

/**
 * Optional Supabase sync, deliberately separate from browser-local saves.
 * Cloud records are personal user-owned archives, not trusted coach outputs
 * or AI-training records. The database enforces user-specific RLS.
 */
export class CoachCloudHistory {
  constructor(private readonly userId: string) {}

  get available() { return Boolean(supabase); }

  async list(): Promise<SavedCoachChat[]> {
    if (!supabase) return [];
    const { data, error } = await supabase.from("coach_conversations")
      .select("id,title,updated_at,initial_fen,game_title,replay_moves,replay_ply,pgn")
      .eq("user_id", this.userId)
      .order("updated_at", { ascending: false }).limit(20);
    if (error) throw new Error("Cloud chat list unavailable");
    const rows = (data || []) as ConversationRow[];
    if (rows.length === 0) return [];
    const ids = rows.map(x => x.id);
    const { data: messages, error: messageError } = await supabase.from("coach_messages")
      .select("conversation_id,message_seq,role,content")
      .in("conversation_id", ids)
      .order("message_seq", { ascending: true })
      .limit(2000);
    if (messageError) throw new Error("Cloud chat messages unavailable");
    const byId = new Map<string, CoachMessage[]>();
    for (const row of (messages || []) as MessageRow[]) {
      if (row.role !== "student" && row.role !== "coach") continue;
      const items = byId.get(row.conversation_id) || [];
      if (items.length < 100) items.push({ role: row.role, text: row.content });
      byId.set(row.conversation_id, items);
    }
    const chats: SavedCoachChat[] = [];
    for (const row of rows) {
      const initialFen = row.initial_fen || new Chess().fen();
      let game: Chess;
      try { game = new Chess(initialFen); } catch { continue; }
      if (!Array.isArray(row.replay_moves) || row.replay_moves.length > 400) continue;
      const moves: string[] = [];
      let valid = true;
      for (const san of row.replay_moves) {
        if (typeof san !== "string") { valid = false; break; }
        try { moves.push(game.move(san).san); }
        catch { valid = false; break; }
      }
      if (!valid) continue;
      let headers={};let studentColour:"white"|"black"|"unknown"="unknown";
      if(row.pgn&&row.pgn.length<=200000)try{const imported=new Chess();imported.loadPgn(row.pgn);const h=imported.getHeaders();headers=reviewHeaders(h);studentColour=h.CedarStudySide==="white"||h.CedarStudySide==="black"?h.CedarStudySide:"unknown";}catch{/* Legacy archive. */}
      chats.push({
        id: row.id, label: row.title.slice(0, 55),
        updatedAt: Date.parse(row.updated_at) || 0, initialFen,
        messages: byId.get(row.id) || [], moves,
        ply: Math.min(Math.max(0, row.replay_ply || 0), moves.length),
        gameTitle: row.game_title || "Exploration board",headers,studentColour
      });
    }
    return chats;
  }

  async save(chat: SavedCoachChat): Promise<void> {
    if (!supabase) throw new Error("Supabase is not configured");
    if (chat.messages.length > 100 || chat.moves.length > 400) throw new Error("Chat archive too large");
    const chess = new Chess(chat.initialFen);
    for (const san of chat.moves.slice(0,chat.ply)) chess.move(san);
    const currentFen=chess.fen();
    for (const san of chat.moves.slice(chat.ply)) chess.move(san);
    for(const [k,v] of Object.entries(chat.headers||{}))if(typeof v==="string")chess.setHeader(k,v);
    if(chat.studentColour&&chat.studentColour!=="unknown")chess.setHeader("CedarStudySide",chat.studentColour);
    const { error } = await supabase.from("coach_conversations").upsert({
      id: chat.id, user_id: this.userId, title: chat.label.slice(0, 55),
      mode: "teach", source: "coach_arena",
      initial_fen: chat.initialFen, current_fen: currentFen,
      pgn: chess.pgn(), replay_moves: chat.moves, replay_ply: chat.ply,
      game_title: chat.gameTitle.slice(0, 100),
      updated_at: new Date(chat.updatedAt).toISOString()
    }, { onConflict: "id" });
    if (error) throw new Error("Could not sync the conversation");
    if (chat.messages.length > 0) {
      const rows = chat.messages.map((m, i) => ({
        conversation_id: chat.id, user_id: this.userId,
        message_seq: i, role: m.role, content: m.text.slice(0, 6000),
        is_trusted: false
      }));
      const { error: rowsError } = await supabase.from("coach_messages")
        .upsert(rows, { onConflict: "conversation_id,message_seq" });
      if (rowsError) throw new Error("Conversation saved, but messages did not finish syncing");
    }
  }

  async remove(id: string): Promise<void> {
    if (!supabase) return;
    const { error } = await supabase.from("coach_conversations")
      .delete().eq("user_id", this.userId).eq("id", id);
    if (error) throw new Error("Could not delete cloud chat");
  }
}
