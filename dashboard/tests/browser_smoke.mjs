/**
 * Tes regresi khusus dashboard. Memerlukan Node 22+ dan Chrome/Edge yang terpasang.
 * Tidak menggunakan basis data, kredensial, impor Python, maupun API produksi.
 * Jalankan: node dashboard/tests/browser_smoke.mjs
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFile, mkdtemp, rm, access, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const profile = await mkdtemp(path.join(tmpdir(), 'arunika-ui-test-'));
const examples = [{ label: 'Wardah', value: 31383000, orders: 40 }];
const fixture = {
  filters: { start: '2026-01-01', end: '2026-09-20' },
  options: { channels: ['Shopee', 'Tokopedia'], statuses: ['COMPLETED'], categories: ['Skincare'], brands: ['Wardah'], products: ['WRD-SKC-001'] },
  metrics: {
    net_sales: 31383000, gross_sales: 32383000, orders: 241, units: 374,
    eligible_orders: 241, completed_orders: 240, sales_after_discount: 32383000,
    discount_total: 1000000, average_order_value: 130220, returned_orders: 7,
    returned_order_lines: 8, order_return_rate: 2.9, line_return_rate: 2.1,
    returned_units: 8,
    processed_refund_amount: 50000, return_rate: 2.1,
  },
  charts: {
    month: [{ label: '2026-08', net: 1000000, gross: 1200000 }, { label: '2026-09', net: 2000000, gross: 2500000 }],
    channel: examples, brand: examples, category: examples, sku: examples, status: examples,
    product: [{ label: 'Wardah UV Shield Aqua Fresh Essence SPF 50 PA++++ 30ml', quantity: 30, net_sales: 1000000 }],
    city: [{ label: 'Yogyakarta', value: 1000000 }],
    promo: [{ label: 'NaN', value: 0, orders: 1 }],
  },
  returns: {
    by_status: [{ label: 'PENDING', events: 21, units: 21, refunded_events: 0, processed_refund_amount: 0 }],
    by_refund_status: [{ label: 'PENDING', events: 21, processed_refund_amount: 0 }],
    by_channel: [{ label: 'Shopee', events: 21, units: 21, pending_events: 21, rejected_events: 0, processed_refund_amount: 0 }],
    by_reason: [{ label: 'Produk rusak', events: 21, units: 21, processed_refund_amount: 0 }],
    monthly: [],
    rows: Array.from({ length: 21 }, (_, index) => ({ return_date: '2026-09-20',
      return_id: 'RET-' + String(index + 1).padStart(3, '0'), return_line_number: 1,
      channel_name: 'Shopee', order_id: 'ORDER-' + (index + 1), source_line_number: 1,
      product_id: 'WRD-SKC-001', product_name: 'Wardah UV Shield', return_status: 'PENDING',
      return_reason: 'Produk rusak', quantity_returned: 1,
      refund_status: 'PENDING', refund_amount: null })),
  },
  observability: {
    latest_run: {
      run_id: 'test-pipeline-001', status: 'SUCCESS', started_at: '2026-11-14T00:35:00+07:00',
      loaded_records: 448, fact_inserted_records: 448,
      report_summary: { return_warehouse: { facts_written: 100 } },
      auxiliary_sources: [
        { source_name: 'PROMO_MASTER', source_records: 24, processed: 24, validated: 12,
          catalog_checked: 24, catalog_validated: 12, duplicates: 12, catalog_duplicates: 12 },
        { source_name: 'RETURN_EVENTS', validation_scope: 'delta', source_records: 4,
          processed: 3, unchanged: 1, raw_inserted: 3, validated: 1, duplicates: 1,
          rejected: 1, warehouse_written: 1 },
      ],
    },
    pipeline_success_rate: 100, pipeline_duration: 3.1, rejected_record_rate: 5.8,
    source_freshness: [], stages: [], known_city_coverage_rate: 100,
  },
  rows: Array.from({ length: 61 }, (_, i) => ({
    order_id: 'ORDER-' + i, order_date: '2026-09-20', channel_name: 'Shopee',
    product_name: 'Wardah UV Shield Aqua Fresh Essence SPF 50 PA++++ 30ml',
    category: 'Skincare', status: 'COMPLETED', quantity: 2, returned_units: 1,
    processed_refund_amount: 5000, net_amount: 137800,
  })),
};
let fail = false;
let blockChart = false;
let dashboardRequests = 0;
const requests = [];
const ngrokBypassHeaders = [];
let pipelineRunCount = 0;
let activeRunId = null;
const progressReadsByRun = new Map();
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) {
    requests.push(url.pathname);
    ngrokBypassHeaders.push(req.headers['ngrok-skip-browser-warning']);
    res.setHeader('Content-Type', 'application/json');
    if (url.pathname === '/api/dashboard') {
      dashboardRequests++;
      res.statusCode = fail ? 503 : 200;
      res.end(JSON.stringify(fail ? { error: 'Fixture: database unavailable' } : fixture));
    } else if (url.pathname === '/api/admin/operations') {
      res.end(JSON.stringify({ failed_runs_last_7_days: 1, stale_fact_correction_count: 1,
        stale_fact_corrections: [{ source_name: 'Return / SHOPEE', source_order_id: 'RET-UI-001',
          source_line_number: 2, record_type: 'RETURN', rejected_run_id: 'run-return-001',
          rejection_reason: 'return_date harus berformat YYYY-MM-DD' }], recent_runs: [{
        run_id: 'test-run-001', status: 'SUCCESS', started_at: '2026-09-20T10:00:00+07:00',
        ended_at: '2026-09-20T10:00:02+07:00', duration_seconds: 2,
        extracted_records: 20, validated_records: 18, rejected_records: 2,
        duplicate_records: 0, incremental_records: 18, loaded_records: 18,
        source_records: 120, skipped_unchanged_records: 100, fact_skipped_records: 0,
        outcome_message: '18 fact ditulis ke warehouse.',
        report_summary: { raw: { new_or_changed: 0 }, auxiliary_sources: [
          { source_name: 'RETURN_EVENTS', validation_scope: 'delta', source_records: 4,
            processed: 3, unchanged: 1, raw_inserted: 3, validated: 1, duplicates: 1,
            rejected: 1, warehouse_written: 1 },
        ] },
        source_metrics: [
          { source_name: 'PRODUCT_MASTER', source_records: 20, extracted_records: 0, validated_records: 20,
            rejected_records: 0, duplicate_records: 0 },
          { source_name: 'SHOPEE', source_records: 120, skipped_unchanged_records: 100,
            extracted_records: 20, validated_records: 18, rejected_records: 2, duplicate_records: 0 },
        ],
      }] }));
    } else if (url.pathname === '/api/pipeline/run') {
      pipelineRunCount++;
      activeRunId = 'fixture-run-' + pipelineRunCount;
      progressReadsByRun.set(activeRunId, 0);
      res.end(JSON.stringify({ status: 'started', run_id: activeRunId }));
    } else if (url.pathname === '/api/pipeline/progress') {
      const runId = url.searchParams.get('run_id') || activeRunId;
      const reads = progressReadsByRun.get(runId) || 0;
      progressReadsByRun.set(runId, reads + 1);
      if (runId === 'fixture-run-1' && reads === 0) {
        res.statusCode = 503;
        res.end(JSON.stringify({ error: 'Fixture: temporary status interruption' }));
        return;
      }
      const isFirstPoll = runId === 'fixture-run-1' && reads === 1;
      res.end(JSON.stringify({ run: {
        run_id: runId,
        status: isFirstPoll ? 'RUNNING' : 'SUCCESS',
        current_stage: isFirstPoll ? 'staging_load' : 'completed',
        ended_at: '2026-11-15T10:00:02+07:00',
        extracted_records: 0,
        loaded_records: 0,
        source_metrics: [],
        report_summary: { auxiliary_sources: [] },
        outcome_message: 'Pipeline selesai tanpa data baru atau perubahan untuk diproses.',
      } }));
    } else if (url.pathname === '/api/ingestion/upload') {
      res.end(JSON.stringify({ rows_appended: 20, source: 'shopee', next_step: 'Jalankan pipeline.' }));
    } else res.end('{}');
    return;
  }
  try {
    if (url.pathname === '/') {
      const child = await readFile(path.join(root, 'templates/dashboard.html'), 'utf8');
      const content = child.match(/\{% block page_content %\}([\s\S]*?)\{% endblock %\}/)?.[1];
      if (content === undefined) throw new Error('Dashboard content block was not found');
      let template = await readFile(path.join(root, 'templates/base.html'), 'utf8');
      template = template.replace('{% block page_content %}{% endblock %}', content);
      for (const partial of ['filters', 'transactions', 'returns', 'settings', 'footer']) {
        const include = `{% include "${partial}.html" %}`;
        const markup = await readFile(path.join(root, `templates/${partial}.html`), 'utf8');
        template = template.replace(include, markup);
      }
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end(template
        .replace(/\{\{ url_for\('static', filename='([^']+)'[^}]*\}\}/g, (_, file) => '/static/' + file)
        .replace(/\{\{\s*current_year\s*\}\}/g, String(new Date().getFullYear())));
      return;
    }
    if (blockChart && url.pathname.includes('chart.umd')) throw new Error('Offline chart test');
    const target = path.resolve(root, '.' + url.pathname);
    if (!target.startsWith(path.join(root, 'static') + path.sep)) throw new Error('Not a static file');
    const types = { '.js': 'text/javascript', '.css': 'text/css' };
    res.setHeader('Content-Type', (types[path.extname(target)] || 'application/octet-stream') + '; charset=utf-8');
    res.end(await readFile(target));
  } catch {
    res.statusCode = 404;
    res.end('Not found');
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
console.log('Test server ready');
let browser;
let socket;
try {
  const candidates = [
    process.env.BROWSER_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  let executable;
  for (const candidate of candidates) {
    try { await access(candidate); executable = candidate; break; } catch { /* Try next browser. */ }
  }
  assert.ok(executable, 'Set BROWSER_PATH to a Chromium browser executable.');
  browser = spawn(executable, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions', '--remote-allow-origins=*',
    '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0',
    '--user-data-dir=' + profile, 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  browser.on('error', error => console.error(error.message));
  let port;
  for (let i = 0; i < 100; i++) {
    try { port = (await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; break; } catch { await wait(100); }
  }
  assert.ok(port, 'Browser remote debugging did not start.');
  console.log('Browser ready');
  const pages = await (await fetch('http://127.0.0.1:' + port + '/json')).json();
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Browser WebSocket timeout')), 10000);
    socket.addEventListener('open', () => { clearTimeout(timer); resolve(); }, { once: true });
    socket.addEventListener('error', () => { clearTimeout(timer); reject(new Error('Browser WebSocket error')); }, { once: true });
  });
  console.log('Browser connected');
  let id = 0;
  const pending = new Map();
  const errors = [];
  socket.addEventListener('message', async event => {
    let payload = event.data;
    if (typeof payload !== 'string') {
      payload = payload instanceof ArrayBuffer
        ? Buffer.from(payload).toString('utf8')
        : typeof payload?.text === 'function'
          ? await payload.text()
          : Buffer.from(payload).toString('utf8');
    }
    const message = JSON.parse(payload);
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails);
    if (message.id) {
      const callback = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) callback.reject(new Error(JSON.stringify(message.error)));
      else callback.resolve(message.result);
    }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const requestId = ++id;
    const timeout = setTimeout(() => reject(new Error('CDP timeout: ' + method)), 10000);
    pending.set(requestId, {
      resolve: value => { clearTimeout(timeout); resolve(value); },
      reject: error => { clearTimeout(timeout); reject(error); },
    });
    socket.send(JSON.stringify({ id: requestId, method, params }));
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  const until = async expression => {
    for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await wait(50); }
    throw new Error('Timed out: ' + expression);
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: 'window.__intervals=[]; const originalInterval=window.setInterval; window.setInterval=(fn, ms)=>{ if(ms===30000) window.__intervals.push(fn); return originalInterval(fn,ms); };',
  });
  await send('Page.navigate', { url: origin });
  await until("document.getElementById('metric-orders')?.textContent === '241'");
  assert.equal(await evaluate("document.querySelectorAll('.site-footer').length"), 1, 'Footer renders exactly once');
  assert.equal(await evaluate("document.querySelector('.main-content').compareDocumentPosition(document.querySelector('.site-footer')) & Node.DOCUMENT_POSITION_FOLLOWING"), 4, 'Footer follows main content');
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.site-footer')).position"), 'static', 'Footer stays in normal document flow');
  assert.equal(await evaluate("document.querySelector('.site-footer').textContent.includes('Arunika Beauty Indonesia') && document.querySelector('.site-footer').textContent.includes('E-Commerce Sales Data Pipeline & Analytics Dashboard')"), true, 'Footer contains the brand and dashboard description');
  assert.equal(await evaluate("document.getElementById('copyright-year').textContent === new Intl.DateTimeFormat('en', {year:'numeric', timeZone:'Asia/Jakarta'}).format(new Date())"), true, 'Footer copyright year is current in the Jakarta timezone');
  assert.equal(await evaluate("['mailto:rinaldihamzah37@gmail.com','https://linkedin.com/in/rinaldi-hamzah','https://github.com/RinaldiHamzah'].every(href => document.querySelector('.site-footer a[href=\"' + href + '\"] svg[aria-hidden=\"true\"]'))"), true, 'Footer contains accessible icon links for email, LinkedIn, and GitHub');
  assert.equal(await evaluate("document.querySelector('.site-footer a[href^=\"tel:\"]') === null && document.querySelector('.site-footer a[href*=\"portopoliorinaldi\"]') === null"), true, 'Footer omits phone and portfolio links');
  assert.equal(await evaluate("document.getElementById('channel-insight').textContent.includes('Top Channel: Wardah') && document.getElementById('channel-insight').textContent.includes('100.0%')"), true);
  assert.equal(await evaluate("document.getElementById('product-insight').textContent.includes('Terlaris: Wardah UV Shield') && document.getElementById('product-insight').textContent.includes('30 unit sebelum retur')"), true);
  assert.ok(ngrokBypassHeaders.length > 0 && ngrokBypassHeaders.every(value => value === 'true'),
    'Dashboard API requests bypass the ngrok free-tier interstitial');
  await until("document.getElementById('metric-returned-units')?.textContent === '8'");
  await until("document.getElementById('return-total')?.textContent === '21 event'");
  assert.equal(await evaluate("document.querySelector('.return-events-disclosure').open"), false);
  assert.equal(await evaluate("document.getElementById('return-event-rows').textContent.includes('Produk rusak')"), true);
  assert.equal(await evaluate("document.getElementById('return-page-info').textContent.includes('Halaman 1 / 3')"), true);
  await evaluate("document.getElementById('return-next-page').click()");
  assert.equal(await evaluate("document.getElementById('return-page-info').textContent.includes('Halaman 2 / 3')"), true);
  await evaluate("document.getElementById('return-prev-page').click()");
  console.log('Initial render ready');
  assert.equal(await evaluate("document.querySelectorAll('.chart-data').length"), 7);
  await evaluate("document.querySelector('[data-overview-tab=sales]').click()");
  await until("!!window.Chart.getChart(document.getElementById('promo-chart'))");
  assert.equal(await evaluate("window.Chart.getChart(document.getElementById('promo-chart')).data.labels.includes('—')"), true);
  for (const width of [320, 375, 640, 768, 1024, 1440]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
    for (const tab of ['summary', 'sales', 'products']) {
      await evaluate("location.hash='overview'; document.querySelector('[data-overview-tab=" + tab + "]').click()");
      await wait(100);
      assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true, 'Overflow at ' + width + '/' + tab);
      assert.equal(await evaluate("document.querySelectorAll('[data-overview-panel]:not([hidden])').length"), 1);
    }
    for (const page of ['transactions', 'returns', 'settings']) {
      await evaluate("location.hash='" + page + "'");
      await until("document.querySelector('.dashboard-page.active')?.dataset.page === '" + page + "'");
      assert.equal(await evaluate("document.querySelector('[data-page-link=\\\"" + page + "\\\"]')?.classList.contains('active')"), true);
      assert.equal(await evaluate("document.querySelectorAll('.site-footer').length"), 1, 'Footer remains available on ' + page);
      await wait(100);
      assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true, 'Overflow at ' + width + '/' + page);
    }
    if (width <= 640) {
      assert.equal(await evaluate("getComputedStyle(document.querySelector('#transaction-rows tr')).display"), 'block');
      assert.equal(await evaluate("document.querySelector('#transaction-rows td').dataset.label"), 'Tanggal');
      assert.equal(await evaluate("document.querySelectorAll('#transaction-rows tr:first-child td').length"), 12);
    }
  }
  await evaluate("location.hash='overview'; document.getElementById('tab-summary').focus(); document.getElementById('tab-summary').dispatchEvent(new KeyboardEvent('keydown', {key:'ArrowRight', bubbles:true}))");
  assert.equal(await evaluate("document.getElementById('tab-sales').getAttribute('aria-selected')"), 'true');
  await evaluate("location.hash='transactions'");
  await wait(100);
  await evaluate("document.getElementById('next-page').click(); document.activeElement.blur()");
  assert.equal(await evaluate("document.getElementById('page-info').textContent"), 'Halaman 2 / 3');
  const previousRequests = dashboardRequests;
  await evaluate('window.__intervals[0]()');
  await until("!document.getElementById('refresh-button').disabled");
  assert.ok(dashboardRequests > previousRequests, 'Auto refresh requested dashboard');
  assert.equal(await evaluate("document.getElementById('page-info').textContent"), 'Halaman 2 / 3');
  await evaluate("location.hash='overview'; document.getElementById('reset-button').click()");
  await until("!document.getElementById('refresh-button').disabled");
  assert.equal(await evaluate("document.getElementById('page-info').textContent"), 'Halaman 1 / 3');
  await evaluate("location.hash='settings'; document.getElementById('admin-token').value='fixture-only'; document.getElementById('operations-button').click()");
  await until("document.querySelectorAll('#operation-run-rows td').length===10");
  assert.equal(await evaluate("!document.getElementById('stale-corrections-panel').classList.contains('hidden')"), true);
  assert.equal(await evaluate("document.getElementById('stale-corrections-rows').textContent.includes('RET-UI-001')"), true);
  assert.equal(await evaluate("document.getElementById('stale-corrections-rows').textContent.includes('Return / SHOPEE')"), true);
  assert.equal(await evaluate("document.querySelector('#operation-run-rows td:nth-child(4)').textContent.includes('2026')"), true);
  assert.equal(await evaluate("document.querySelector('#operation-run-rows td:last-child').textContent"), '1');
  assert.equal(await evaluate("document.getElementById('operation-latest-sales-facts').textContent"), '18');
  assert.equal(await evaluate("document.getElementById('operation-latest-return-facts').textContent"), '1');
  await evaluate("document.querySelector('.run-explanation').open=true");
  assert.equal(await evaluate("document.querySelector('.run-explanation').textContent.includes('18 fact ditulis')"), true);
  assert.equal(await evaluate("['Total valid:', 'Total ditolak:', 'Total duplikat:', 'Fact Sales ditulis:', 'Fact Return ditulis:'].some(label => document.querySelector('.run-explanation .run-findings').textContent.includes(label))"), false);
  assert.equal(await evaluate("document.querySelector('.run-explanation').textContent.includes('Ringkasan Record')"), true);
  assert.equal(await evaluate("document.querySelector('.run-explanation').textContent.includes('Raw Layer')"), true);
  assert.equal(await evaluate("document.querySelector('.run-explanation').textContent.includes('Quality Check — Return')"), true);
  assert.equal(await evaluate("document.querySelector('.run-explanation').textContent.includes('Warehouse Layer')"), true);
  assert.equal(await evaluate("document.querySelector('.run-explanation').textContent.includes('JUMLAH BARIS DALAM DATABASE')"), false);
  assert.equal(await evaluate("document.querySelector('.run-explanation').textContent.includes('warehouse.fact_sales')"), false);
  for (const width of [320, 375, 640, 1440]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
    await wait(100);
    assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true, 'Run explanation overflow at ' + width);
  }
  await evaluate("document.getElementById('run-pipeline').click()");
  assert.equal(await evaluate("document.querySelector('.run-explanation').textContent.includes('Rincian per Sumber')"), true);
  assert.equal(await evaluate("document.querySelector('.run-explanation').textContent.includes('Sumber Tambahan')"), false);
  assert.equal(await evaluate("document.querySelectorAll('.run-explanation .quality-source-list').length"), 1);
  assert.equal(await evaluate("document.querySelectorAll('.run-explanation .quality-source-detail').length"), 7);
  await evaluate("document.querySelector('.quality-source-detail summary').click()");
  assert.equal(await evaluate("document.querySelector('.quality-source-detail').open"), true);
  assert.equal(await evaluate("document.querySelector('.run-explanation').textContent.includes('Warehouse tidak dijalankan')"), false);
  await until("document.getElementById('pipeline-progress').textContent.includes('staging_load')");
  assert.equal(await evaluate("document.getElementById('upload-button').textContent"), 'Upload CSV', 'Upload label stays stable while pipeline runs');
  assert.equal(await evaluate("document.getElementById('upload-button').disabled"), true, 'Upload is disabled while pipeline runs');
  assert.ok(requests.includes('/api/pipeline/run'));
  await until("document.getElementById('run-pipeline').disabled===false");
  const runsBeforeUpload = pipelineRunCount;
  await evaluate("const input=document.getElementById('upload-file'); const dt=new DataTransfer(); dt.items.add(new File(['order_id\\n1'], 'new-batch.csv', {type:'text/csv'})); input.files=dt.files; input.dispatchEvent(new Event('change')); document.getElementById('upload-button').click()");
  await until("document.getElementById('upload-status').textContent.includes('Data belum diproses')");
  assert.equal(pipelineRunCount, runsBeforeUpload, 'Successful upload does not start a pipeline');
  assert.equal(await evaluate("document.getElementById('run-pipeline').disabled"), false, 'Pipeline can be started after upload');
  assert.equal(await evaluate("document.getElementById('upload-button').disabled"), false, 'Another source can be uploaded before the run');
  await evaluate("document.getElementById('run-pipeline').click()");
  await until("document.getElementById('run-pipeline').disabled===false");
  assert.equal(pipelineRunCount, runsBeforeUpload + 1, 'Manual run starts exactly one pipeline after upload');
  assert.equal(await evaluate("document.getElementById('upload-status').classList.contains('hidden')"), true, 'Completed run details stay in pipeline history');
  assert.equal(await evaluate("document.getElementById('upload-button').disabled"), false, 'Upload is re-enabled after the run completes');
  fail = true;
  await send('Page.navigate', { url: origin + '/?case=initial-failure#settings' });
  await until("document.getElementById('message')?.textContent.includes('unavailable')");
  assert.equal(await evaluate("document.getElementById('settings').classList.contains('active')"), true);
  fail = false;
  await evaluate("document.getElementById('refresh-button').click()");
  await until("document.getElementById('metric-orders').textContent==='241'");
  assert.equal(await evaluate("document.getElementById('pipeline-volume').textContent"), '448 fact sales · 100 fact return dimuat');
  blockChart = true;
  await send('Page.navigate', { url: origin + '/?case=offline-chart' });
  await until("document.getElementById('metric-orders')?.textContent==='241'");
  assert.equal(await evaluate("document.querySelector('.chart-data').open"), true);
  assert.equal(await evaluate("document.querySelectorAll('.chart-table tbody tr').length>0"), true);
  blockChart = false;
  await send('Page.navigate', { url: origin + '/?case=screenshots' });
  await until("document.getElementById('metric-orders')?.textContent==='241'");
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  for (const [page, name] of [['overview', 'dashboard-overview'], ['transactions', 'dashboard-transactions'], ['returns', 'dashboard-returns'], ['settings', 'dashboard-settings']]) {
    await evaluate(`location.hash='${page}'`);
    await wait(200);
    const screenshot = await send('Page.captureScreenshot', { format: 'png' });
    const target = path.join(tmpdir(), 'arunika-' + name + '.png');
    await writeFile(target, Buffer.from(screenshot.data, 'base64'));
    console.log('SCREENSHOT ' + target);
  }
  assert.deepEqual(errors, [], 'No uncaught JavaScript errors');
  console.log('PASS: 6 widths × 6 views; tabs; mobile cards; pagination; refresh; reset; upload; run; history; API recovery; chart fallback.');
} finally {
  socket?.close();
  browser?.kill();
  server.closeAllConnections();
  server.close();
  await wait(1000);
  // Hapus hanya profil peramban sementara yang dibuat khusus oleh tes ini.
  if (path.dirname(profile) === path.resolve(tmpdir()) && path.basename(profile).startsWith('arunika-ui-test-')) {
    await rm(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 500 }).catch(() => {});
  }
}
