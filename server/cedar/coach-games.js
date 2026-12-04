import { Chess } from "chess.js";
import { requirePlayer, allowRequest, sendJson } from "./_auth.js";

const cache = new Map();
const USERNAME = /^[a-zA-Z0-9_-]{2,30}$/;
const MAX_GAMES = 8;
const MAX_RESPONSE_BYTES = 2_000_000;
const MAX_GAME_BYTES = 35_000;
const VALID_PLATFORMS = new Set(["chesscom", "lichess"]);

async function fetchBounded(url, accept, signal) {
  const response = await fetch(url, {
    headers: { Accept: accept, "User-Agent": "Cedar-Chess-Coach-Arena/0.1 (+public completed game export)" },
    signal,redirect:"error"
  });
  if (!response.ok) throw new Error("Public game export unavailable (" + response.status + ").");
  const len = Number(response.headers.get("content-length") || "0");
  if (len > MAX_RESPONSE_BYTES) throw new Error("The selected archive is too large.");
  const reader = response.body?.getReader();
  if (!reader) {
    const data = await response.text();
    if (data.length > MAX_RESPONSE_BYTES) throw new Error("Too much game data.");
    return data;
  }
  const parts = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value?.byteLength || 0;
      if (total > MAX_RESPONSE_BYTES) throw new Error("Game export is too large.");
      if (value) parts.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const part of parts) { bytes.set(part, at); at += part.length; }
  return new TextDecoder().decode(bytes);
}

function splitPgn(pgn) {
  const parts = pgn.trim().split(/(?=^\[Event\s+")/m).filter(Boolean);
  return parts.length ? parts : [pgn];
}
export function gameCard(pgn, fallbackId) {
  if (typeof pgn !== "string" || !pgn.trim() || pgn.length > MAX_GAME_BYTES) return null;
  try {
    const game = new Chess();
    game.loadPgn(pgn);
    const h = game.getHeaders();
    const declared=pgn.match(/^\[Result "([^"]+)"\]/m)?.[1];
    if(!["1-0","0-1","1/2-1/2"].includes(declared)||declared!==h.Result)return null;
    if (game.history().length === 0 || !["1-0","0-1","1/2-1/2"].includes(h.Result)) return null;
    if (/\b(?:in progress|playing now|live game)\b/i.test(h.Event || "")) return null;
    return {
      id: fallbackId,
      white: String(h.White || "White").slice(0, 45),
      black: String(h.Black || "Black").slice(0, 45),
      date: String(h.Date || "").slice(0, 20),
      result: String(h.Result || "").slice(0, 10),
      event: String(h.Event || "Completed game").slice(0, 90),
      pgn
    };
  } catch { return null; }
}

export async function chesscomGames(username, signal) {
  // Official public monthly archives: choose the newest populated month.
  const raw = await fetchBounded(
    "https://api.chess.com/pub/player/" + encodeURIComponent(username) + "/games/archives",
    "application/json", signal
  );
  const indexes = JSON.parse(raw)?.archives;
  if (!Array.isArray(indexes) || indexes.length === 0) return [];
  const allowed = indexes.filter(a =>
    typeof a === "string" && new RegExp("^https://api\\.chess\\.com/pub/player/" + username + "/games/\\d{4}/\\d{2}$", "i").test(a)
  );
  if (!allowed.length) return [];
  // URL remains on the exact official host and API path. Never fetch user URLs.
  for (const address of allowed.slice(-2).reverse()) {
    const text = await fetchBounded(address, "application/json", signal);
    const rows = JSON.parse(text)?.games;
    if (!Array.isArray(rows)) continue;
    const seen=new Set();
    const result = rows
      .slice(-MAX_GAMES * 2)
      .reverse()
      .map((g, i) => gameCard(g?.pgn, "chesscom-" + String(g?.uuid || i)))
      .filter(Boolean).filter(g=>{if(seen.has(g.pgn))return false;seen.add(g.pgn);return true;});
    if (result.length) return result.slice(0, MAX_GAMES);
  }
  return [];
}

export async function lichessGames(username, signal, limit=MAX_GAMES) {
  limit=[8,25,50,100].includes(limit)?limit:MAX_GAMES;
  const url = "https://lichess.org/api/games/user/" + encodeURIComponent(username)
    + "?max=" + limit + "&moves=true&tags=true&clocks=false&evals=false&opening=true&ongoing=false&finished=true&sort=dateDesc";
  const text = await fetchBounded(url, "application/x-chess-pgn", signal);
  return splitPgn(text)
    .map((pgn, i) => gameCard(pgn, "lichess-" + i))
    .filter(Boolean)
    .slice(0, limit);
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return sendJson(res, 405, { error: "GET required." });
  }
  const player = await requirePlayer(req, res);
  if (!player) return;
  if (!allowRequest(player.id, "coach-games", 4, 10 * 60_000)) {
    return sendJson(res, 429, { error: "Please wait before importing more games." });
  }
  const p = typeof req.query?.platform === "string" ? req.query.platform : "";
  const username = typeof req.query?.username === "string" ? req.query.username.trim() : "";
  if (!VALID_PLATFORMS.has(p) || !USERNAME.test(username)) {
    return sendJson(res, 400, { error: "Enter a valid Chess.com or Lichess username." });
  }
  const requested=Number(req.query?.limit||MAX_GAMES);
  const limit=p==="lichess"&&[8,25,50,100].includes(requested)?requested:MAX_GAMES;
  const key = p + ":" + username.toLowerCase()+":"+limit;
  const cached = cache.get(key);
  if (cached?.until > Date.now()) return sendJson(res, 200, cached.data);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), limit>8?45000:9500);
  try {
    const games = p === "chesscom"
      ? await chesscomGames(username, controller.signal)
      : await lichessGames(username, controller.signal,limit);
    const data = { platform: p, username, count: games.length, games };
    if (cache.size > 100) cache.clear();
    cache.set(key, { until: Date.now() + 120_000, data });
    return sendJson(res, 200, data);
  } catch {
    return sendJson(res, 502, {
      error: "Could not retrieve recent public completed games. Try again later, or upload a PGN.",
      fallback: true
    });
  } finally {
    clearTimeout(timeout);
  }
}
