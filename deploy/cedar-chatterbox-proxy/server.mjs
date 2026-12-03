import http from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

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
    { headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(3000) }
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
  const res = await fetch(url, { headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(3000) });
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
    signal: AbortSignal.timeout(4500),
  });
  if (!res.ok) {
    throw new Error(`Compute instances.get failed: ${res.status}`);
  }
  const data = await res.json();
  return {
    status: data.status || 'UNKNOWN',
    startEpoch: data.lastStopTimestamp || data.creationTimestamp,
    lastStarted: data.lastStartTimestamp ?? null,
    lastStopped: data.lastStopTimestamp ?? null,
    internalIp: data.networkInterfaces?.[0]?.networkIP || null,
  };
}

async function startInstance(epoch) {
  const token = await getAccessToken();
  // Compute Engine deduplicates this request across Cloud Run instances and retries.
  const digest = createHash('sha256').update(`${GCE_INSTANCE}:${epoch}`).digest('hex');
  const id = `${digest.slice(0,8)}-${digest.slice(8,12)}-4${digest.slice(13,16)}-8${digest.slice(17,20)}-${digest.slice(20,32)}`;
  const res = await fetch(`${instanceBaseUrl()}/start?requestId=${id}`, {
    method: 'POST',
    signal: AbortSignal.timeout(6000),
    headers: { Authorization: `Bearer ${token}`, 'Content-Length': '0' },
  });
  if (!res.ok && res.status !== 409) {
    throw new Error(`Compute instances.start failed: ${res.status}`);
  }
}

async function workerStatus(info, authHeader) {
  const base = {model: MODEL, revision: REVISION, ready: false, vm_status: info.status};
  if (info.status === 'TERMINATED' || info.status === 'STOPPED') return {...base, state: 'stopped', last_started_at: info.lastStarted, last_stopped_at: info.lastStopped};
  if (info.status === 'STOPPING' || info.status === 'SUSPENDING') return {...base, state: 'stopping'};
  if (['PROVISIONING','STAGING','REPAIRING'].includes(info.status)) return {...base, state: 'starting_vm'};
  if (info.status !== 'RUNNING' || !info.internalIp) return {...base, state: 'unavailable'};
  try {
    const response = await fetch(`http://${info.internalIp}:${TARGET_PORT}/health`, {
      headers: {Authorization: authHeader}, signal: AbortSignal.timeout(3000), cache: 'no-store',
    });
    if (response.status === 401 || response.status === 403) return {...base, state: 'unavailable', reason: 'worker_authentication'};
    if (response.status === 503) return {...base, state: 'loading_model'};
    if (!response.ok) return {...base, state: 'unavailable', reason: 'worker_http'};
    const health = await response.json();
    if (health.model !== MODEL || health.revision !== REVISION) return {...base, state: 'unavailable', reason: 'worker_model_identity'};
    if (health.failed) return {...base, state: 'unavailable', reason: 'worker_preload_failed'};
    const state = !health.ready ? 'loading_model' : health.busy ? 'busy' : 'ready';
    return {...base, ready: state === 'ready', state, download_at_runtime: false};
  } catch (error) {
    if (error?.cause?.code === 'ECONNREFUSED') return {...base, state: 'starting_container', reason: 'connection_refused'};
    return {...base, state: 'unavailable', reason: error?.name === 'TimeoutError' ? 'network_timeout' : 'network_error'};
  }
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

export const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url || '/', 'http://localhost');

    const authHeader = `Bearer ${await getInternalIdToken()}`;

    if (req.method === 'GET' && reqUrl.pathname === '/health') {
      return sendJson(res, 200, await workerStatus(await getInstance(), authHeader));
    }

    if (req.method === 'POST' && reqUrl.pathname === '/prepare') {
      const info = await getInstance();
      const state = await workerStatus(info, authHeader);
      if (state.state !== 'stopped') return sendJson(res, 200, state);
      if (!info.startEpoch) return sendJson(res, 503, {...state, state: 'unavailable'});
      await startInstance(info.startEpoch);
      return sendJson(res, 202, {...state, state: 'starting_vm'});
    }

    if (req.method === 'POST' && reqUrl.pathname === '/synthesize') {
      const controller = new AbortController();
      const abortUpstream = () => { if (!res.writableFinished) controller.abort(); };
      res.once('close', abortUpstream);
      try {
        const rawBody = await readBody(req);
        const info = await getInstance();
        const state = await workerStatus(info, authHeader);
        if (!state.ready || !info.internalIp) {
          return sendJson(res, 503, {
            error: 'Chatterbox GPU warming up or unavailable',
            state: state.state,
            vm_status: state.vm_status,
            fallback: true,
          });
        }
        const headers = { 'Content-Type': 'application/json' };
        if (authHeader) headers.Authorization = authHeader;
        const upstream = await fetch(`http://${info.internalIp}:${TARGET_PORT}/synthesize`, {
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
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Cedar Chatterbox proxy listening on :${PORT} -> ${GCP_PROJECT}/${GCE_ZONE}/${GCE_INSTANCE}`);
  });
}
