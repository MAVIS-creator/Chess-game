const rateBuckets = new Map();

const firstHeader = (value) => (Array.isArray(value) ? value[0] : value ?? "");

export const sendJson = (res, status, payload) => {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
};

const sameOriginRequest = (req) => {
  const origin = firstHeader(req.headers.origin);
  const host = firstHeader(req.headers.host);
  if (!origin || !host) {
    return true;
  }

  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
};

export const requirePlayer = async (req, res, options = {}) => {
  if (!sameOriginRequest(req)) {
    sendJson(res, 403, { error: "Cross-origin request rejected." });
    return null;
  }

  const supabaseUrl = (process.env.VITE_SUPABASE_URL ?? "").replace(/\/$/, "");
  const publishableKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "";
  const authorization = firstHeader(req.headers.authorization);

  if (!supabaseUrl || !publishableKey || !authorization.startsWith("Bearer ")) {
    sendJson(res, 401, { error: "Authentication required." });
    return null;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7500);

  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: publishableKey,
        Authorization: authorization
      },
      signal: controller.signal
    });

    if (!response.ok) {
      sendJson(res, 401, { error: "Invalid or expired session." });
      return null;
    }

    const user = await response.json();
    if (!user?.id || typeof user.id !== "string") {
      sendJson(res, 401, { error: "Invalid session." });
      return null;
    }

    if (!options.allowRestricted) {
      // Checked on every authenticated API route, including unrelated Cedar
      // game APIs, rather than trusting a hidden admin link or browser state.
      const requestPath = String(req.url || "");
      const coachRequest = requestPath.includes("/api/coach");
      const authHeaders = { apikey: publishableKey, Authorization: authorization };
      const checks = await Promise.all([
        fetch(supabaseUrl + "/rest/v1/cedar_account_restrictions?" +
          "user_id=eq." + encodeURIComponent(user.id) +
          "&lifted_at=is.null&select=scope,expires_at",{
            headers:authHeaders,signal:controller.signal
          }),
        ...(coachRequest ? [
          fetch(supabaseUrl + "/rest/v1/coach_suspensions?" +
            "user_id=eq." + encodeURIComponent(user.id) +
            "&revoked_at=is.null&select=scope,expires_at",{
              headers:authHeaders,signal:controller.signal
            })
        ] : [])
      ]);
      if (checks.some(response => !response.ok)) {
        sendJson(res,503,{error:"Account access checks are unavailable."});
        return null;
      }
      const rows = (await Promise.all(checks.map(response=>response.json()))).flat();
      const now = Date.now();
      const active = rows.some(item =>
        (!item.expires_at || Date.parse(item.expires_at) > now) &&
        (item.scope === "site" || (coachRequest && (
          item.scope === "coach_arena"
        )))
      );
      if (active) {
        sendJson(res,403,{error:"This Cedar Chess account has been restricted. Contact support to appeal.",code:"account_restricted"});
        return null;
      }
    }
    return user;
  } catch {
    sendJson(res, 503, { error: "Authentication or access verification unavailable." });
    return null;
  } finally {
    clearTimeout(timeout);
  }
};

export const allowRequest = (userId, bucket, limit = 60, windowMs = 60_000) => {
  const now = Date.now();
  const key = `${bucket}:${userId}`;
  const existing = rateBuckets.get(key);

  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }

  if (existing.count >= limit) {
    return false;
  }

  existing.count += 1;
  return true;
};
