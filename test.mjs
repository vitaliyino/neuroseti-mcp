import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createMcpHttpServer, TOOL_DEFINITIONS } from './server.mjs';

const VALID_KEY = `nsr_${'A'.repeat(40)}`;
const FAKE_KEY = `nsr_${'Z'.repeat(40)}`;

test('MCP v0.8.0 health, auth rejection, 31 tools, 5 prompts, 3 resources and fail-closed 401/429', async () => {
  const seenUrls = [];
  const seenTools = [];
  const mockFetch = async (url, init) => {
    const auth = init?.headers?.Authorization || '';
    if (init?.headers?.['X-Mcp-Tool']) seenTools.push(init.headers['X-Mcp-Tool']);
    seenUrls.push(String(url));
    if (auth === `Bearer ${FAKE_KEY}`) {
      return new Response(JSON.stringify({ ok: false, error: { code: 'invalid_api_key' } }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      });
    }
    const u = String(url);
    if (u.includes('/data/models/recommend')) {
      return new Response(JSON.stringify({ ok: true, data: { task: 'code', primary: 'claude-sonnet-5-5' } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (u.includes('/data/models/gpt-6.2-sol')) {
      return new Response(JSON.stringify({ ok: true, data: { id: 'gpt-6.2-sol', vendor: 'OpenAI' } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (u.includes('/data/models')) {
      return new Response(JSON.stringify({ ok: true, data: { count: 63, models: [{ id: 'gpt-6.2-sol' }] } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (u.includes('/data/tg/search')) {
      return new Response(JSON.stringify({ ok: true, data: { count: 2, posts: [] } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (u.includes('/data/ru/cbr/bic/044525225')) {
      return new Response(JSON.stringify({ ok: true, data: { bic: '044525225', name: 'ПАО СБЕРБАНК' } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (u.includes('/data/ru/calendar/add-workdays')) {
      return new Response(JSON.stringify({ ok: true, data: { result_date: '2027-01-18' } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (u.includes('/data/ru/okved/62.01')) {
      return new Response(JSON.stringify({ ok: true, data: { code: '62.01' } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (u.includes('/data/mcp/search')) {
      return new Response(JSON.stringify({ ok: true, data: { count: 3, servers: [] } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (u.includes('/data/errors/search')) {
      return new Response(JSON.stringify({ ok: true, data: { count: 1, errors: [{ code: 'HTTP 403' }] } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (u.includes('/data/ru/company/')) {
      return new Response(JSON.stringify({ ok: true, data: { inn: '5402076457', msp_category: 1 } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (
      u.includes('/data/ru/software-registry/search') ||
      u.includes('/data/med/') ||
      u.includes('/data/ip/trademarks/search') ||
      u.includes('/data/ecom/') ||
      u.includes('/data/construction/') ||
      u.includes('/data/real-estate/') ||
      u.includes('/data/market/') ||
      u.includes('/data/ru/counterparty/') ||
      u.endsWith('/data/quota')
    ) {
      return new Response(JSON.stringify({ ok: true, data: { count: 1, items: [] } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (u.endsWith('/api/open-data/stats')) {
      return new Response(JSON.stringify({ ok: true, data: { pg_live_rows_total: 485782 } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (u.endsWith('/balance')) {
      return new Response(JSON.stringify({ balance_kopecks: 125000, balance_rub: 1250, currency: 'RUB' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: 'mock-answer' } }],
        usage: { prompt_tokens: 10, completion_tokens: 5 },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  };

  const server = createMcpHttpServer({ apiBase: 'http://mock/api/v1', fetchImpl: mockFetch });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  async function rpc(key, body) {
    return fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  try {
    // 1. Health check & /.well-known/mcp.json discovery card
    const health = await fetch(`${base}/health`);
    assert.equal(health.status, 200);
    const hJson = await health.json();
    assert.equal(hJson.tools, 31);
    assert.equal(hJson.prompts, 5);
    assert.equal(hJson.resources, 3);
    assert.equal(hJson.version, '0.9.0');
    assert.equal(hJson.models, 94);
    assert.equal(hJson.llm_models, 60);
    assert.equal(hJson.media_models, 34);
    assert.equal(TOOL_DEFINITIONS.length, 31);

    const card = await fetch(`${base}/.well-known/mcp.json`);
    assert.equal(card.status, 200);
    const cardJson = await card.json();
    assert.equal(cardJson.tools.length, 31);
    assert.equal(cardJson.prompts.length, 5);
    assert.equal(cardJson.resources.length, 3);

    // 2. Unauthorized without valid nsr_ key
    const unauth = await rpc(null, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
    assert.equal(unauth.status, 401);

    // 3. tools/list returns 31 tools
    const listRes = await rpc(VALID_KEY, { jsonrpc: '2.0', id: 2, method: 'tools/list' });
    assert.equal(listRes.status, 200);
    const listJson = await listRes.json();
    assert.equal(listJson.result.tools.length, 31);

    // 4. Fake regex-valid key must FAIL on list_models (no hardcoded bypass!)
    const fakeRes = await rpc(FAKE_KEY, {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'list_models', arguments: {} },
    });
    const fakeJson = await fakeRes.json();
    assert.equal(fakeJson.result.isError, true);
    assert.match(fakeJson.result.content[0].text, /HTTP 401/);

    // 5. Real proxied calls across all domains
    const calls = [
      ['list_models', { category: 'llm' }],
      ['get_model_info', { id: 'gpt-6.2-sol' }],
      ['kwork_benchmark_lookup', { task: 'code', budget: 'mid' }],
      ['tg_search_posts', { q: 'Claude', days: 30 }],
      ['ru_bic_lookup', { bic: '044525225' }],
      ['ru_workdays', { date: '2026-12-30', add_days: 5 }],
      ['ru_okved_search', { code: '62.01' }],
      ['find_mcp_server', { q: '1с', rf_ok: true }],
      ['diagnose_llm_error', { q: '403' }],
      ['ru_company_by_inn', { inn: '5402076457' }],
      ['ru_software_registry_search', { q: 'Сибирь' }],
      ['med_drugs_search', { q: 'ибупрофен', znvlp: true }],
      ['med_license_check', { inn: '3300018149' }],
      ['med_icd10_search', { code: 'J06' }],
      ['ip_trademarks_search', { q: 'Яндекс', actual_only: true }],
      ['ecom_markirovka_check', { q: 'футболка' }],
      ['ecom_tnved_search', { q: 'худи' }],
      ['construction_contractor_check', { inn: '5907056036' }],
      ['real_estate_search', { mode: 'projects', region: 'Москва' }],
      ['real_estate_search', { mode: 'houses', city: 'Новосибирск', q: 'Ленина' }],
      ['real_estate_search', { mode: 'developer', developer_inn: '7707083893' }],
      ['real_estate_mortgage_calc', { price: 10000000, down_payment: 2000000, years: 20 }],
      ['ru_market_salaries', { role: 'llm' }],
      ['ru_freelance_vs_api', { task: 'договор' }],
      ['ru_counterparty_360', { inn: '7705552444' }],
      ['ru_counterparty_batch', { inns: ['7705552444', '5047176993'], live_sro: false }],
      ['get_data_quota', {}],
      ['get_balance', {}],
      ['compare_models', { models: ['gpt-6.1-sol', 'qwen3.8-max'], prompt: 'test' }],
    ];

    let reqId = 10;
    for (const [name, args] of calls) {
      const r = await rpc(VALID_KEY, {
        jsonrpc: '2.0',
        id: reqId++,
        method: 'tools/call',
        params: { name, arguments: args },
      });
      const j = await r.json();
      assert.ok(!j.result.isError, `Tool ${name} should succeed, got: ${JSON.stringify(j)}`);
    }

    assert.ok(seenUrls.some((u) => u.includes('/data/models?category=llm')));
    assert.ok(seenUrls.some((u) => u.includes('/data/ru/cbr/bic/044525225')));
    assert.ok(seenUrls.some((u) => u.includes('/data/ru/calendar/add-workdays')));
    assert.ok(seenTools.includes('list_models'));
    assert.ok(seenTools.includes('ru_market_salaries'));
    assert.ok(seenTools.includes('ru_freelance_vs_api'));
    assert.ok(seenTools.includes('ru_counterparty_360'));
    assert.ok(seenTools.includes('ru_counterparty_batch'));
    assert.ok(seenTools.includes('get_data_quota'));

    // Red input: ru_counterparty_batch with empty inns -> isError=true
    const badBatch = await (
      await rpc(VALID_KEY, {
        jsonrpc: '2.0',
        id: 89,
        method: 'tools/call',
        params: { name: 'ru_counterparty_batch', arguments: { inns: [] } },
      })
    ).json();
    assert.equal(badBatch.result.isError, true);

    // 6. MCP Prompts & Resources (v0.7.0)
    const pList = await (await rpc(VALID_KEY, { jsonrpc: '2.0', id: 90, method: 'prompts/list' })).json();
    assert.equal(pList.result.prompts.length, 5);

    const pGet = await (
      await rpc(VALID_KEY, {
        jsonrpc: '2.0',
        id: 91,
        method: 'prompts/get',
        params: { name: 'check_counterparty_rf', arguments: { inn: '7705552444' } },
      })
    ).json();
    assert.match(pGet.result.messages[0].content.text, /7705552444/);

    const rList = await (await rpc(VALID_KEY, { jsonrpc: '2.0', id: 92, method: 'resources/list' })).json();
    assert.equal(rList.result.resources.length, 3);

    const rRead = await (
      await rpc(VALID_KEY, {
        jsonrpc: '2.0',
        id: 93,
        method: 'resources/read',
        params: { uri: 'neuroseti://stats' },
      })
    ).json();
    assert.match(rRead.result.contents[0].text, /485782/);

    // 7. Red inputs for unknown prompt & unknown resource -> JSON-RPC -32602
    const badPrompt = await (
      await rpc(VALID_KEY, {
        jsonrpc: '2.0',
        id: 94,
        method: 'prompts/get',
        params: { name: 'does_not_exist' },
      })
    ).json();
    assert.equal(badPrompt.error.code, -32602);

    const badRes = await (
      await rpc(VALID_KEY, {
        jsonrpc: '2.0',
        id: 95,
        method: 'resources/read',
        params: { uri: 'neuroseti://unknown' },
      })
    ).json();
    assert.equal(badRes.error.code, -32602);
  } finally {
    server.close();
  }
});

test('POST /mcp enforces 256 KiB body limit (Content-Length & chunked stream) returning 413', async () => {
  let fetchCalled = false;
  const server = createMcpHttpServer({
    apiBase: 'http://mock/api/v1',
    fetchImpl: async () => {
      fetchCalled = true;
      return new Response('{}', { status: 200 });
    },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Oversized body with Content-Length header (> 256 KiB)
    const oversizedPayload = JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'ask_model', arguments: { model: 'gpt-6.2-sol', prompt: 'x'.repeat(260 * 1024) } },
    });
    assert.ok(Buffer.byteLength(oversizedPayload, 'utf8') > 256 * 1024);

    const res1 = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${VALID_KEY}`,
        'content-type': 'application/json',
      },
      body: oversizedPayload,
    });
    assert.equal(res1.status, 413);
    const body1 = await res1.json();
    assert.match(body1.error.message, /Payload Too Large/i);
    assert.equal(fetchCalled, false);

    // 2. Oversized chunked streaming request without Content-Length header:
    //    server must respond 413 and abort immediately once > 256 KiB (well before all 10 chunks).
    const chunkedResult = await new Promise((resolve, reject) => {
      let written = 0;
      let timer = null;
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port,
          path: '/mcp',
          method: 'POST',
          headers: {
            Authorization: `Bearer ${VALID_KEY}`,
            'content-type': 'application/json',
            'transfer-encoding': 'chunked',
          },
        },
        (res) => {
          if (timer) clearInterval(timer);
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => {
            req.destroy();
            resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8'), written });
          });
        },
      );
      req.on('error', (err) => {
        if (timer) clearInterval(timer);
        if (err.code === 'ECONNRESET' || err.code === 'EPIPE') return;
        reject(err);
      });

      const chunk = Buffer.alloc(64 * 1024, 0x61);
      timer = setInterval(() => {
        if (req.destroyed || written >= 10) {
          clearInterval(timer);
          if (!req.destroyed) req.end();
          return;
        }
        written += 1;
        req.write(chunk);
      }, 10);
    });

    assert.equal(chunkedResult.status, 413);
    assert.ok(chunkedResult.written <= 6, `Expected early abort around 5 chunks, wrote ${chunkedResult.written}`);
    assert.equal(fetchCalled, false);
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
});

test('Outbound fetch calls attach AbortSignal timeout and abort hanging upstream', async () => {
  const seenSignals = [];
  const server = createMcpHttpServer({
    apiBase: 'http://mock/api/v1',
    upstreamTimeoutMs: 60,
    fetchImpl: async (url, init) => {
      seenSignals.push({ url: String(url), signal: init?.signal });
      if (String(url).includes('/data/quota')) {
        return await new Promise((_, reject) => {
          if (init?.signal) {
            init.signal.addEventListener('abort', () => reject(init.signal.reason || new Error('Aborted')));
          }
        });
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const okRes = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${VALID_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'list_models', arguments: {} },
      }),
    });
    assert.equal(okRes.status, 200);
    assert.ok(seenSignals[0].signal instanceof AbortSignal, 'fetch must receive an AbortSignal');

    const timeoutRes = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${VALID_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'get_data_quota', arguments: {} },
      }),
    });
    const timeoutJson = await timeoutRes.json();
    assert.equal(timeoutJson.result.isError, true);
    assert.equal(seenSignals[1].signal.aborted, true);
  } finally {
    server.close();
  }
});

test('Path parameters (id, inn, bic, okved, icd10) reject invalid/traversal values before fetch', async () => {
  const fetchedUrls = [];
  const server = createMcpHttpServer({
    apiBase: 'http://mock/api/v1',
    fetchImpl: async (url) => {
      fetchedUrls.push(String(url));
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  const invalidCalls = [
    ['get_model_info', { id: '../../admin' }],
    ['get_model_info', { id: 'gpt-6/../../secret' }],
    ['ru_bic_lookup', { bic: '12345' }],
    ['ru_bic_lookup', { bic: '../044525225' }],
    ['ru_okved_search', { code: '../62.01' }],
    ['ru_company_by_inn', { inn: '12345' }],
    ['ru_company_by_inn', { inn: '../7705552444' }],
    ['med_icd10_search', { code: '../../etc/passwd' }],
    ['construction_contractor_check', { inn: '7705552444?evil=1' }],
    ['real_estate_search', { mode: 'developer', developer_inn: '../7707083893' }],
    ['ru_counterparty_360', { inn: 'not-an-inn' }],
    ['ru_counterparty_batch', { inns: ['7705552444', '../bad'] }],
  ];

  try {
    let id = 200;
    for (const [name, args] of invalidCalls) {
      const res = await fetch(`${base}/mcp`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${VALID_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: id++,
          method: 'tools/call',
          params: { name, arguments: args },
        }),
      });
      const json = await res.json();
      assert.equal(json.result.isError, true, `Expected ${name}(${JSON.stringify(args)}) to fail validation`);
    }
    assert.equal(fetchedUrls.length, 0, `Invalid params must never trigger upstream fetch, got: ${fetchedUrls.join(', ')}`);
  } finally {
    server.close();
  }
});
