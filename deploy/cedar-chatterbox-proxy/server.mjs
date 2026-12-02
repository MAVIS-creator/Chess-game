import http from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setTimeout as delay } from 'node:timers/promises';

const PORT = Number(process.env.PORT || 8080);
const GCP_PROJECT = process.env.GCP_PROJECT || 'joint-inspection-510310';
const GCE_ZONE = process.env.GCE_ZONE || 'us-central1-a';
const GCE_INSTANCE = process.env.GCE_INSTANCE || 'cedar-chatterbox-gpu';
const TARGET_PORT = Number(process.env.TARGET_PORT || 8080);
const MODEL = process.env.CHATTERBOX_MODEL || 'ResembleAI/chatterbox-turbo';
const REVISION = process.env.CHATTERBOX_REVISION || '749d1c1a46eb10492095d68fbcf55691ccf137cd';
const PROXY_AUDIENCE = process.env.PROXY_AUDIENCE || 'https://cedar-chatterbox-staging-567370443508.us-central1.run.app';

let cachedToken = null;
let cachedTokenExpiresAt = 0;
let cachedIdToken = null;
let cachedIdTokenExpiresAt = 0;

async function getAccessToken() {
  if (cachedToken && Date.now() < cachedTokenExpiresAt) {
    return cachedToken;
  }
  const res = await fetch(
    'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',
    { headers: { 'Metadata-Flavor': 'Google' } }
  );
  if (!res.ok) {
    throw new Error(`Metadata token failed: ${res.status}`);
  }
  const data = await res.json();
  cachedToken = data.access_token;
  cachedTokenExpiresAt = Date.now() + Math.max(30, Number(data.expires_in || 300) - 60) * 1000;
  return cachedToken;
}

async function getInternalIdToken() {
  if (cachedIdToken && Date.now() < cachedIdTokenExpiresAt) {
    return cachedIdToken;
  }
  const url = `http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity?audience=${encodeURIComponent(PROXY_AUDIENCE)}&format=full`;
  const res = await fetch(url, { headers: { 'Metadata-Flavor': 'Google' } });
  if (!res.ok) {
    throw new Error(`Metadata identity failed: ${res.status}`);
  }
  const jwt = (await res.text()).trim();
  cachedIdToken = jwt;
  cachedIdTokenExpiresAt = Date.now() + 45 * 60 * 1000;
  return cachedIdToken;
}

function instanceBaseUrl() {
  return `https://compute.googleapis.com/compute/v1/projects/${GCP_PROJECT}/zones/${GCE_ZONE}/instances/${GCE_INSTANCE}`;
}

async function getInstance() {
  const token = await getAccessToken();
  const res = await fetch(instanceBaseUrl(), {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error(`Compute instances.get failed: ${res.status}`);
  }
  const data = await res.json();
  return {
    status: data.status || 'UNKNOWN',
    internalIp: data.networkInterfaces?.[0]?.networkIP || null,
  };
}

async function startInstance() {
  const token = await getAccessToken();
  const res = await fetch(`${instanceBaseUrl()}/start`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Length': '0' },
  });
  if (!res.ok && res.status !== 409) {
    throw new Error(`Compute instances.start failed: ${res.status}`);
  }
}

async function probeHealth(ip, authHeader, timeoutMs = 3000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = authHeader ? { Authorization: authHeader } : {};
    const res = await fetch(`http://${ip}:${TARGET_PORT}/health`, {
      headers,
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!res.ok) {
      console.error(`probeHealth HTTP ${res.status} from ${ip}`);
      return null;
    }
    return await res.json();
  } catch (err) {
    console.error(`probeHealth error for ${ip}:`, err?.cause?.code || err?.message || err);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function ensureVmReady({ wake = false, maxWaitMs = 115000, authHeader = '', signal } = {}) {
  const deadline = Date.now() + maxWaitMs;
  signal?.throwIfAborted();
  let info = await getInstance();

  if (!wake) {
    if (info.status !== 'RUNNING' || !info.internalIp) {
      return { ready: false, vmStatus: info.status, internalIp: info.internalIp, health: null };
    }
    const health = await probeHealth(info.internalIp, authHeader, 3500);
    return {
      ready: Boolean(health?.ready === true),
      vmStatus: info.status,
      internalIp: info.internalIp,
      health,
    };
  }

  let startRequested = false;
  while (Date.now() < deadline) {
    signal?.throwIfAborted();
    if (info.status === 'RUNNING' && info.internalIp) {
      const health = await probeHealth(info.internalIp, authHeader, 3000);
      if (health?.ready === true) {
        return { ready: true, vmStatus: 'RUNNING', internalIp: info.internalIp, health };
      }
    } else if ((info.status === 'TERMINATED' || info.status === 'STOPPED') && !startRequested) {
      await startInstance();
      startRequested = true;
    }
    await delay(2500, undefined, { signal });
    info = await getInstance();
  }

  return { ready: false, vmStatus: info.status, internalIp: info.internalIp, health: null };
}

function sendJson(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

async function readBody(req, limitBytes = 32768) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > limitBytes) {
      throw new Error('Request body too large');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url || '/', 'http://localhost');

    const authHeader = `Bearer ${await getInternalIdToken()}`;

    if (req.method === 'GET' && reqUrl.pathname === '/health') {
      const wake = reqUrl.searchParams.get('wake') === '1';
      const state = await ensureVmReady({ wake, maxWaitMs: wake ? 155000 : 3500, authHeader });
      if (state.health) {
        return sendJson(res, 200, { ...state.health, vm_status: state.vmStatus });
      }
      return sendJson(res, 200, {
        model: MODEL,
        revision: REVISION,
        ready: false,
        download_at_runtime: false,
        vm_status: state.vmStatus,
      });
    }

    if (req.method === 'POST' && reqUrl.pathname === '/synthesize') {
      const controller = new AbortController();
      const abortUpstream = () => { if (!res.writableFinished) controller.abort(); };
      res.once('close', abortUpstream);
      try {
        const rawBody = await readBody(req);
        const state = await ensureVmReady({ wake: true, maxWaitMs: 115000, authHeader, signal: controller.signal });
        if (!state.ready || !state.internalIp) {
          return sendJson(res, 503, {
            error: 'Chatterbox GPU warming up or unavailable',
            vm_status: state.vmStatus,
            fallback: true,
          });
        }
        const headers = { 'Content-Type': 'application/json' };
        if (authHeader) headers.Authorization = authHeader;
        const upstream = await fetch(`http://${state.internalIp}:${TARGET_PORT}/synthesize`, {
          method: 'POST',
          headers,
          body: rawBody,
          signal: controller.signal,
        });
        if (!upstream.ok || !upstream.body) {
          await upstream.body?.cancel();
          return sendJson(res, upstream.ok ? 502 : upstream.status, {
            error: 'Chatterbox upstream synthesis failed',
            fallback: true,
          });
        }
        res.writeHead(200, {
          'Content-Type': upstream.headers.get('content-type') || 'application/x-ndjson',
          'Cache-Control': 'no-store',
        });
        await pipeline(Readable.fromWeb(upstream.body), res, { signal: controller.signal });
      } finally {
        res.off('close', abortUpstream);
      }
      return;
    }

    sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    if (res.destroyed) return;
    if (!res.headersSent) {
      sendJson(res, 500, { error: err?.message || 'Proxy error', fallback: true });
    } else if (!res.destroyed) {
      res.destroy();
    }
  }
});

server.requestTimeout = 180000;
server.headersTimeout = 30000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Cedar Chatterbox proxy listening on :${PORT} -> ${GCP_PROJECT}/${GCE_ZONE}/${GCE_INSTANCE}`);
});
