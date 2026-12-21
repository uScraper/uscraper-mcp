// MCP boundary and contract verification — hostile input handling, exact API
// wire shapes, markdown-preset exposure, research-synthesis surfacing, budget
// enforcement, forbidden-surface absence and credential isolation. Speaks real
// JSON-RPC over stdio to the actual server process, with the uScraper API
// replaced by a deterministic in-process mock.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

const SERVER = new URL('./dist/index.js', import.meta.url).pathname;
const PACKAGE = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const API_KEY = process.env.USCRAPER_TEST_KEY ?? 'uc_test_key_for_validation_only';

let passed = 0;
let failed = 0;
const check = (name, pass, detail = '') => {
  if (pass) passed++; else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
};

const apiCalls = [];

function jsonResponse(res, status, payload) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(payload));
}

const mockApi = createServer((req, res) => {
  let raw = '';
  req.on('data', (chunk) => { raw += chunk; });
  req.on('end', () => {
    const path = new URL(req.url, 'http://mock.local').pathname.replace(/^\/api\/v1/, '');
    let body;
    try { body = raw ? JSON.parse(raw) : undefined; } catch { body = undefined; }
    apiCalls.push({ method: req.method, path, body });

    if (req.method === 'POST' && path === '/scrape') {
      return jsonResponse(res, 200, {
        job: { id: 'job-1', type: 'scrape_urls', status: 'completed', pages_succeeded: 1, pages_failed: 0, credits_charged: 1 },
        records: [{ url: body?.urls?.[0] ?? 'https://example.com/', data: { markdown: '# Example', metadata: { title: 'Example' } } }],
      });
    }
    if (req.method === 'POST' && path === '/crawl') {
      return jsonResponse(res, 202, { id: 'job-crawl', type: 'crawl_site', status: 'queued', pages_succeeded: 0, pages_failed: 0, credits_charged: 0 });
    }
    if (req.method === 'GET' && path === '/usage') {
      return jsonResponse(res, 200, {
        credits_balance: 999,
        period: { credits_used: 1, pages_extracted: 1, jobs_submitted: 1 },
      });
    }
    if (req.method === 'GET' && path === '/research/research-1') {
      return jsonResponse(res, 200, {
        id: 'research-1',
        question: 'Is Example claims grounded?',
        status: 'completed',
        phase: 'finished',
        sources: [
          { title: 'Evidence page', url: 'https://example.com/evidence', snippet: 'evidence' },
        ],
        extraction: {
          job_id: 'job-research',
          job_status: 'completed',
          pages_succeeded: 1,
          pages_failed: 0,
          rows_extracted: 1,
          dataset_id: 'dataset-research',
        },
        synthesis_status: 'completed',
        synthesis: {
          findings: [
            {
              claim: 'Example claim is supported by retrieved evidence.',
              confidence: 'high',
              citations: [
                { url: 'https://example.com/evidence', evidence_quote: 'verbatim evidence quote' },
              ],
            },
          ],
          conflicts: ['One source disagrees on a minor detail'],
          missing_information: ['Independent confirmation is missing'],
          uncertainty: 'Only one evidence source was available.',
          dropped_ungrounded_claims: 2,
        },
      });
    }

    return jsonResponse(res, 404, { code: 'not_found', title: 'not found', status: 404 });
  });
});

await new Promise((resolve) => mockApi.listen(0, '127.0.0.1', resolve));
const apiBase = `http://127.0.0.1:${mockApi.address().port}/api/v1`;

function spawnServer() {
  return spawn('node', [SERVER], {
    env: { ...process.env, USCRAPER_API_KEY: API_KEY, USCRAPER_API_BASE: apiBase },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

function makeRpc(proc) {
  let buffer = '';
  const pending = new Map();
  proc.stdout.on('data', (chunk) => {
    buffer += chunk.toString();
    let index;
    while ((index = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        if (msg.id !== undefined && pending.has(msg.id)) {
          pending.get(msg.id)(msg);
          pending.delete(msg.id);
        }
      } catch { /* server diagnostics are not JSON-RPC */ }
    }
  });

  return {
    call(method, params, id) {
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error(`rpc timeout: ${method}`)), 10000);
        pending.set(id, (msg) => {
          clearTimeout(timeout);
          resolve(msg);
        });
        proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
      });
    },
    notify(method, params = {}) {
      proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
    },
  };
}

const proc = spawnServer();
const rpc = makeRpc(proc);
let stderr = '';
proc.stderr.on('data', (chunk) => { stderr += chunk.toString(); });

try {
  // handshake — serverInfo.version must track package.json, never hardcoded drift
  const init = await rpc.call('initialize', {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'boundary-test', version: '0.1' },
  }, 1);
  check('handshake', init.result?.serverInfo?.name === 'uscraper');
  check('serverInfo.version tracks package.json', init.result?.serverInfo?.version === PACKAGE.version,
    `${init.result?.serverInfo?.version} vs ${PACKAGE.version}`);
  rpc.notify('notifications/initialized');

  // tool enumeration — forbidden surface check (no admin/billing ops)
  const tools = await rpc.call('tools/list', {}, 2);
  const toolList = tools.result?.tools ?? [];
  const names = toolList.map((t) => t.name);
  check('tool count bounded', names.length <= 20, `${names.length} tools`);
  const forbidden = names.filter((n) => /admin|billing|key|workspace|user|secret|token|delete|export|subscription/i.test(n));
  check('no administrative/billing/key-management surface', forbidden.length === 0, forbidden.join(',') || 'clean');

  // markdown is deliberately exposed on scrape and crawl tool schemas
  const scrapeTool = toolList.find((t) => t.name === 'uscraper_scrape');
  const crawlTool = toolList.find((t) => t.name === 'uscraper_crawl');
  check('scrape schema exposes extract_markdown', scrapeTool?.inputSchema?.properties?.extract_markdown?.type === 'boolean');
  check('crawl schema exposes extract_markdown', crawlTool?.inputSchema?.properties?.extract_markdown?.type === 'boolean');

  // exact scrape wire shape: extract.presets is flat; extract.extraction must never appear
  const beforeScrapeCalls = apiCalls.length;
  const scrape = await rpc.call('tools/call', {
    name: 'uscraper_scrape',
    arguments: { urls: ['https://example.com/'], extract_markdown: true, wait: 0 },
  }, 3);
  check('markdown scrape call succeeds', !scrape.error && !scrape.result?.isError);
  const scrapeCall = apiCalls.slice(beforeScrapeCalls).find((c) => c.method === 'POST' && c.path === '/scrape');
  check(
    'scrape sends markdown as flat extract.presets',
    Array.isArray(scrapeCall?.body?.extract?.presets)
      && scrapeCall.body.extract.presets.length === 1
      && scrapeCall.body.extract.presets[0] === 'uscraper.preset.markdown',
    JSON.stringify(scrapeCall?.body?.extract),
  );
  check(
    'scrape never sends nested extract.extraction',
    scrapeCall?.body?.extract && !Object.hasOwn(scrapeCall.body.extract, 'extraction'),
  );

  // exact crawl wire shape — same contract on the asynchronous path
  const beforeCrawlCalls = apiCalls.length;
  const crawl = await rpc.call('tools/call', {
    name: 'uscraper_crawl',
    arguments: { url: 'https://example.com/', extract_markdown: true, max_pages: 1, max_depth: 1 },
  }, 4);
  check('markdown crawl call succeeds', !crawl.error && !crawl.result?.isError);
  const crawlCall = apiCalls.slice(beforeCrawlCalls).find((c) => c.method === 'POST' && c.path === '/crawl');
  check(
    'crawl sends markdown as flat extract.presets',
    Array.isArray(crawlCall?.body?.extract?.presets)
      && crawlCall.body.extract.presets[0] === 'uscraper.preset.markdown',
    JSON.stringify(crawlCall?.body?.extract),
  );
  check(
    'crawl never sends nested extract.extraction',
    crawlCall?.body?.extract && !Object.hasOwn(crawlCall.body.extract, 'extraction'),
  );

  // nested synthesis findings are rendered cleanly by research-status
  const research = await rpc.call('tools/call', {
    name: 'uscraper_research_status',
    arguments: { research_id: 'research-1' },
  }, 5);
  const researchText = research.result?.content?.[0]?.text ?? '';
  check('research status succeeds', !research.error && !research.result?.isError);
  check('research status surfaces synthesis status', researchText.includes('synthesis_status: completed'));
  check('research status surfaces nested finding claim', researchText.includes('Example claim is supported'));
  check('research status surfaces citation source', researchText.includes('source: https://example.com/evidence'));
  check('research status surfaces verbatim evidence', researchText.includes('verbatim evidence quote'));
  check('research status surfaces conflicts', researchText.includes('conflicts:') && researchText.includes('minor detail'));
  check('research status surfaces missing information', researchText.includes('missing_information:') && researchText.includes('Independent confirmation'));
  check('research status surfaces uncertainty', researchText.includes('uncertainty: Only one evidence source'));
  check('research status surfaces dropped-claim count', researchText.includes('dropped_ungrounded_claims: 2'));
  check('research status surfaces extraction state', researchText.includes('extraction: completed') && researchText.includes('extraction_dataset: dataset-research'));
  check('research output is not object-soup', !researchText.includes('[object Object]'));

  // hostile inputs — each must fail validation or explicit scheme enforcement,
  // never silently mutate into a server-side extraction
  const hostile = [
    ['non-url string', 'uscraper_scrape', { urls: ['not-a-url'] }],
    ['javascript: scheme', 'uscraper_scrape', { urls: ['javascript:alert(1)'] }],
    ['file: scheme', 'uscraper_scrape', { urls: ['file:///etc/passwd'] }],
    ['oversized url array', 'uscraper_scrape', { urls: Array(50).fill('https://example.com') }],
    ['empty url array', 'uscraper_scrape', { urls: [] }],
    ['over-budget crawl', 'uscraper_crawl', { url: 'https://example.com', max_pages: 5000 }],
    ['negative depth', 'uscraper_crawl', { url: 'https://example.com', max_depth: -5 }],
    ['type-confused wait', 'uscraper_scrape', { urls: ['https://example.com'], wait: 'forever' }],
    ['unknown tool', 'uscraper_admin_shell', {}],
  ];

  let id = 20;
  for (const [label, tool, args] of hostile) {
    const res = await rpc.call('tools/call', { name: tool, arguments: args }, id++);
    const isError = res.error || res.result?.isError;
    check(`hostile: ${label}`, Boolean(isError), isError ? 'rejected' : 'DANGEROUSLY ACCEPTED');
  }

  // SQL-shaped text inside an otherwise public http(s) URL is not a schema
  // violation — it is ordinary untrusted path data. The boundary property is
  // narrower and stronger: MCP never executes it locally or fetches it
  // directly; it travels only as JSON to the hardened uScraper API boundary.
  const sqlShapedUrl = "https://example.com/'; DROP TABLE--";
  const sqlShaped = await rpc.call('tools/call', {
    name: 'uscraper_scrape',
    arguments: { urls: [sqlShapedUrl], wait: 0 },
  }, id++);
  const sqlShapedCall = [...apiCalls].reverse().find((c) => c.method === 'POST' && c.path === '/scrape');
  check(
    'sql-shaped text confined to JSON API payload',
    !sqlShaped.error && sqlShapedCall?.body?.urls?.[0] === sqlShapedUrl,
  );

  // credential isolation: responses must never echo the API key
  const usage = await rpc.call('tools/call', { name: 'uscraper_usage', arguments: {} }, id++);
  const usageText = JSON.stringify(usage);
  check('credential never echoed in output', !usageText.includes(API_KEY), API_KEY.startsWith('uc_test') ? 'test key absent' : 'KEY LEAK');

  // structural validation depth: nested wrong types
  const nested = await rpc.call('tools/call', {
    name: 'uscraper_crawl',
    arguments: { url: 'https://example.com', include_patterns: 'not-an-array' },
  }, id++);
  check('nested type confusion rejected', Boolean(nested.error || nested.result?.isError));
} catch (e) {
  check('test harness completed', false, e instanceof Error ? e.message : String(e));
} finally {
  proc.kill();
  await new Promise((resolve) => mockApi.close(resolve));
}

if (failed > 0 && stderr.trim()) {
  console.log('--- server stderr ---');
  console.log(stderr.trim().slice(0, 4000));
}
console.log('---');
console.log(`boundary/contract verification: ${passed} pass, ${failed} fail`);
console.log(failed === 0 ? 'MCP-BOUNDARIES-OK' : 'MCP-BOUNDARIES-FAILED');
process.exit(failed === 0 ? 0 : 1);
