import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { test } from 'node:test';
import dispatch from '../api/[route].js';

const contracts = {
  ai: ['POST', true],
  'cedar-access': ['GET', true],
  'cedar-admin-access': ['GET', true],
  'cedar-hub': ['GET', true],
  'cedar-support': ['GET', true],
  'coach-account': ['GET', true],
  'coach-games': ['GET', true],
  'coach-videos': ['GET', true],
  'cedar-admin': ['GET'],
  'coach-admin-payments': ['GET'],
  'coach-bachs-webhook': ['POST'],
  'coach-batch': ['POST'],
  'coach-payments': ['GET'],
  'coach-research': ['POST'],
  'coach-voice': ['POST'],
  coach: ['POST'],
  engine: ['POST'],
};

test('public routes preserve method and authentication responses', async t => {
  const direct = Object.fromEntries(await Promise.all(
    readdirSync(new URL('../api/', import.meta.url))
      .filter(name => name !== '[route].js')
      .map(async name => [name.slice(0, -3), (await import('../api/' + name)).default]),
  ));
  assert.deepEqual(Object.keys(direct).sort(),
    Object.keys(contracts).filter(route => !contracts[route][1]).sort());

  async function invoke(route, method = 'GET', query = 'route=cedar-admin&section=overview') {
    const handler = Object.hasOwn(direct, route) ? direct[route] : dispatch;
    const req = {
      method,
      url: '/api/' + route + '?' + query,
      query: Object.fromEntries(new URLSearchParams(query)),
      headers: {},
    };
    let body;
    const res = { setHeader() {}, end(value) { body = JSON.parse(value); } };
    await handler(req, res);
    return { status: res.statusCode, body };
  }

  for (const [route, [method]] of Object.entries(contracts)) {
    await t.test(route, async () => {
      const wrong = await invoke(route, 'DELETE');
      assert.equal(wrong.status, 405);
      assert.equal(typeof wrong.body.error, 'string');
      if (route === 'coach-bachs-webhook') return; // Signed raw-body scenarios are in coach-api.test.mjs.
      const unauthenticated = await invoke(route, method);
      assert.equal(unauthenticated.status, 401);
      assert.deepEqual(unauthenticated.body, { error: 'Authentication required.' });
    });
  }
  for (const route of ['constructor', '_auth', 'coachTheory', 'coach-games/extra']) {
    const response = await invoke(route, 'GET', 'route=coach-games');
    assert.equal(response.status, 404);
    assert.deepEqual(response.body, { error: 'Not found.' });
  }
});
