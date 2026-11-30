import { requirePlayer, allowRequest, sendJson } from "./_auth.js";

// Video discovery is opt-in: one search from the student, never during each AI reply.
// The API key is server-only. Official YouTube video IDs only; no guessed links.
import { EvidenceCache } from "./_coachCache.js";
const cache=new EvidenceCache({ttlMs:4*3600000});
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return sendJson(res, 405, { error: "GET required." });
  }
  const player = await requirePlayer(req, res);
  if (!player) return;
  const key = process.env.COACH_YOUTUBE_API_KEY;
  if (process.env.COACH_ONLINE_VIDEOS_ENABLED!=="1" || !key) return sendJson(res, 503, {
    error: "YouTube video discovery is not configured yet.", fallback: true
  });
  if (!allowRequest(player.id, "coach-videos", 3, 3600000)) {
    return sendJson(res, 429, { error: "Video searches are limited. Try again later." });
  }
  const topic = typeof req.query?.q === "string" ? req.query.q.trim().slice(0, 110) : "";
  if (topic.length < 3 || !/^[\w\s?!,.'-]+$/.test(topic)) {
    return sendJson(res, 400, { error: "Enter a short chess topic to find videos." });
  }
  const query = "chess grandmaster lesson " + topic;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const cached=await cache.get(cache.key("youtube",{query:query.toLowerCase(),safeSearch:"moderate",region:"global"}),async()=>{
    const params = new URLSearchParams({
      part: "snippet", q: query, type: "video", maxResults: "4",
      safeSearch: "moderate", order: "relevance", key
    });
    const response = await fetch("https://www.googleapis.com/youtube/v3/search?" + params, {
      signal: controller.signal
    });
    if (!response.ok) throw Error("Video search unavailable");
    const data = await response.json();
    const videos = (Array.isArray(data.items) ? data.items : []).flatMap(entry => {
      const id = entry?.id?.videoId;
      if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{11}$/.test(id)) return [];
      return [{
        id, url: "https://www.youtube.com/watch?v=" + id,
        title: String(entry?.snippet?.title || "Chess video").slice(0, 150),
        channel: String(entry?.snippet?.channelTitle || "YouTube channel").slice(0, 80)
      }];
    });
    const result = { topic, videos, notice: "Results come from YouTube search. Cedar has not watched or independently verified these videos." };
    return {...result,retrievedAt:new Date().toISOString()};
    });
    return sendJson(res,200,{...cached.value,cache:cached.cache});
  } catch {
    return sendJson(res, 503, { error: "Video search unavailable. Try again later." });
  } finally { clearTimeout(timer); }
}
