import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { server } from '../deploy/cedar-chatterbox-proxy/server.mjs';

test('GPU preparation is separate from polling and synthesis', async () => {
  let vmStatus = 'TERMINATED';
  let workerResponse = new Response(null,{status:403});
  const starts = [];
  const actualFetch = globalThis.fetch;
  globalThis.fetch = async (input, options) => {
    const url = new URL(input);
    if (url.hostname === 'metadata.google.internal') return url.pathname.endsWith('/identity')
      ? new Response('fixture-identity') : Response.json({access_token:'fixture-token'});
    if (url.hostname === 'compute.googleapis.com') {
      if (options?.method === 'POST') {
        starts.push(url.searchParams.get('requestId'));
        return new Response(null,{status:200});
      }
      return Response.json({status:vmStatus,lastStopTimestamp:'2026-12-03T10:00:00Z',
        networkInterfaces:[{networkIP:'10.128.0.36'}]});
    }
    if (url.hostname === '10.128.0.36' && url.pathname === '/health') return workerResponse.clone();
    if (url.hostname === '10.128.0.36' && url.pathname === '/synthesize') return new Response('test-stream\n');
    throw new Error('Unexpected upstream call');
  };
  try {
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    const call = async (path, method='GET') => actualFetch(`http://127.0.0.1:${server.address().port}${path}`,
      {method,body:method==='POST'?'{}':undefined});
    assert.equal((await (await call('/health?wake=1')).json()).state,'stopped');
    assert.equal((await call('/synthesize','POST')).status,503);
    assert.equal(starts.length,0);
    for(let i=0;i<2;i++) assert.equal((await call('/prepare','POST')).status,202);
    assert.match(starts[0],/^[0-9a-f-]{36}$/);
    assert.equal(starts[0],starts[1]);
    vmStatus='RUNNING';
    assert.equal((await (await call('/health')).json()).reason,'worker_authentication');
    const identity={model:'ResembleAI/chatterbox-turbo',revision:'749d1c1a46eb10492095d68fbcf55691ccf137cd'};
    workerResponse=Response.json({...identity,ready:false});
    assert.equal((await (await call('/health')).json()).state,'loading_model');
    workerResponse=Response.json({...identity,ready:true,busy:true});
    assert.equal((await (await call('/health')).json()).state,'busy');
    workerResponse=Response.json({...identity,ready:true});
    assert.equal(await (await call('/synthesize','POST')).text(),'test-stream\n');
    assert.equal(starts.length,2);
  }finally{
    globalThis.fetch=actualFetch;
    server.close();
    await once(server,'close');
  }
});
