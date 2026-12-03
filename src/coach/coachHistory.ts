import { Chess } from "chess.js";
import { reviewHeaders, type ReviewHeaders } from "./coachReview";

export type CoachMessage = { role: "student" | "coach"; text: string };
export type SavedCoachChat = {
  id: string;
  label: string;
  updatedAt: number;
  messages: CoachMessage[];
  moves: string[];
  initialFen: string;
  ply: number;
  gameTitle: string;
  headers?:ReviewHeaders;
  studentColour?:"white"|"black"|"unknown";
};

const MAX_CHATS = 20;
const MAX_MESSAGES_PER_CHAT = 100;
const MAX_MOVES = 400;
const MAX_LABEL = 55;

/**
 * Private, browser-local Coach Arena history. No audio or provider keys are
 * persisted here. The UI explicitly states it does not sync across devices.
 * A future Cloud SQL adapter can replace this storage boundary.
 */
export class CoachHistoryStore {
  private readonly key: string;

  constructor(userId: string) {
    // The key is per authenticated Cedar account, not display name.
    this.key = "cedar-coach-history:v1:" + userId;
  }

  list(): SavedCoachChat[] {
    try {
      const raw = localStorage.getItem(this.key);
      if (!raw || raw.length > 1_500_000) return [];
      const input: unknown = JSON.parse(raw);
      if (!Array.isArray(input)) return [];
      const chats: SavedCoachChat[] = [];
      for (const item of input.slice(0, MAX_CHATS)) {
        if (!item || typeof item !== "object") continue;
        const candidate = item as Partial<SavedCoachChat>;
        if (typeof candidate.id !== "string" || candidate.id.length > 100) continue;
        if (!Array.isArray(candidate.messages) || candidate.messages.length > MAX_MESSAGES_PER_CHAT) continue;
        if (!Array.isArray(candidate.moves) || candidate.moves.length > MAX_MOVES) continue;
        if (typeof candidate.initialFen !== "string" || candidate.initialFen.length > 130) continue;
        if (typeof candidate.gameTitle !== "string") continue;
        let game: Chess;
        try { game = new Chess(candidate.initialFen); } catch { continue; }
        const moves: string[] = [];
        let valid = true;
        for (const move of candidate.moves) {
          if (typeof move !== "string" || move.length > 20) { valid = false; break; }
          try {
            moves.push(game.move(move).san);
          } catch { valid = false; break; }
        }
        if (!valid) continue;
        const messages: CoachMessage[] = [];
        for (const msg of candidate.messages) {
          if (!msg || (msg.role !== "student" && msg.role !== "coach") ||
            typeof msg.text !== "string" || msg.text.length > 2400) {
            valid = false; break;
          }
          messages.push({ role: msg.role, text: msg.text });
        }
        if (!valid) continue;
        chats.push({
          id: candidate.id,
          label: (typeof candidate.label === "string" ? candidate.label : "Chess study").slice(0, MAX_LABEL),
          updatedAt: Number.isFinite(candidate.updatedAt) ? Number(candidate.updatedAt) : 0,
          messages,
          moves,
          initialFen: candidate.initialFen,
          ply: Number.isInteger(candidate.ply) ? Math.max(0, Math.min(candidate.ply!, moves.length)) : moves.length,
          gameTitle: candidate.gameTitle.slice(0, 100),
          headers:reviewHeaders(candidate.headers||{}),
          studentColour:candidate.studentColour==="white"||candidate.studentColour==="black"?candidate.studentColour:"unknown"
        });
      }
      return chats.sort((a, b) => b.updatedAt - a.updatedAt);
    } catch { return []; }
  }

  save(chat: SavedCoachChat): boolean {
    try {
      const copy: SavedCoachChat = {
        ...chat,
        label: chat.label.slice(0, MAX_LABEL),
        messages: chat.messages.slice(-MAX_MESSAGES_PER_CHAT),
        moves: chat.moves.slice(0, MAX_MOVES),
        updatedAt: chat.updatedAt
      };
      const rest = this.list().filter(item => item.id !== chat.id);
      localStorage.setItem(this.key, JSON.stringify([copy, ...rest].slice(0, MAX_CHATS)));
      return true;
    } catch { return false; }
  }

  delete(id: string): void {
    try { localStorage.setItem(this.key, JSON.stringify(this.list().filter(chat => chat.id !== id))); }
    catch { /* Browser may restrict storage. */ }
  }
}
