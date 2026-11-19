/**
 * Browser E2E smoke test against the isolated Docker dashboard-test service.
 * It uploads one valid website line through the UI, starts the actual worker,
 * and checks run status through the real dashboard API.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile, mkdtemp, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const origin = process.env.DASHBOARD_LIVE_URL || 'http://127.0.0.1:8502';
const token = process.env.DASHBOARD_LIVE_TOKEN || 'isolated-dashboard-test-only';
const root = new URL('../../', import.meta.url);
const sourceFile = new URL('.test_runtime/dashboard-source/website.csv', root);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function parseCsv(text) {
  const records = [];
  let row = [], value = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted && char === '"' && text[i + 1] === '"') { value += '"'; i++; }
    else if (char === '"') quoted = !quoted;
    else if (char === ',' && !quoted) { row.push(value); value = ''; }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[i + 1] === '\n') i++;
      row.push(value); value = '';
      if (row.some(cell => cell !== '')) records.push(row);
      row = [];
    } else value += char;
  }
  if (value || row.length) { row.push(value); records.push(row); }
  return records;
}

const sourceText = await readFile(sourceFile, 'utf8');
const [headers, ...sourceRows] = parseCsv(sourceText.trim());
const index = Object.fromEntries(headers.map((name, i) => [name, i]));
const candidate = sourceRows.find(row => row[index.status]?.toLowerCase() === 'completed');
assert.ok(candidate, 'Test source must contain a completed website row.');
const uploadRow = [...candidate];
const orderId = `WEB-UI-LIVE-${Date.now()}`;
uploadRow[index.invoice_no] = orderId;
const quantity = Number(uploadRow[index.quantity]);
const unitPrice = Number(uploadRow[index.unit_price]);
const discount = Number(uploadRow[index.discount_amount] || 0);
uploadRow[index.total_amount] = (quantity * unitPrice - discount).toFixed(2);
const csvQuote = value => `"${String(value).replaceAll('"', '""')}"`;
const uploadCsv = [headers, uploadRow].map(row => row.map(csvQuote).join(',')).join('\n') + '\n';

const profile = await mkdtemp(path.join(tmpdir(), 'arunika-live-browser-'));
const candidates = [
  process.env.BROWSER_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium',
].filter(Boolean);
let executable;
for (const candidatePath of candidates) {
  try { await access(candidatePath); executable = candidatePath; break; } catch { /* Try another installed browser. */ }
}
assert.ok(executable, 'Set BROWSER_PATH to Chrome or Edge.');
let browser, socket;
try {
  browser = spawn(executable, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions', '--remote-allow-origins=*',
    '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0',
    '--user-data-dir=' + profile, 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  let port;
  for (let i = 0; i < 100; i++) {
    try { port = (await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; break; }
    catch { await wait(100); }
  }
  assert.ok(port, 'Chrome DevTools did not start.');
  const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Chrome DevTools connection timed out.')), 10000);
    socket.addEventListener('open', () => { clearTimeout(timer); resolve(); }, { once: true });
    socket.addEventListener('error', () => { clearTimeout(timer); reject(new Error('Chrome DevTools connection failed.')); }, { once: true });
  });
  let id = 0;
  const pending = new Map();
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const callback = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) callback.reject(new Error(JSON.stringify(message.error)));
      else callback.resolve(message.result);
    }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const requestId = ++id;
    const timer = setTimeout(() => reject(new Error(`CDP timeout: ${method}`)), 15000);
    pending.set(requestId, {
      resolve: value => { clearTimeout(timer); resolve(value); },
      reject: error => { clearTimeout(timer); reject(error); },
    });
    socket.send(JSON.stringify({ id: requestId, method, params }));
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  const until = async (expression, attempts = 90) => {
    for (let i = 0; i < attempts; i++) { if (await evaluate(expression)) return; await wait(500); }
    const diagnostics = await evaluate("JSON.stringify({message:document.getElementById('message')?.textContent,uploadStatus:document.getElementById('upload-status')?.textContent,button:document.getElementById('upload-button')?.textContent})");
    throw new Error(`Timed out waiting for: ${expression}; browser=${diagnostics}`);
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.navigate', { url: `${origin}/#settings` });
  console.log('Connected to live test dashboard');
  await until("document.getElementById('metric-orders') && document.getElementById('upload-button') && typeof document.getElementById('upload-button').onclick==='function'");
  await evaluate(`document.getElementById('admin-token').value=${JSON.stringify(token)}; document.getElementById('upload-source').value='website'`);
  await evaluate(`const input=document.getElementById('upload-file'); const transfer=new DataTransfer(); transfer.items.add(new File([${JSON.stringify(uploadCsv)}], 'live-ui-batch.csv', {type:'text/csv'})); input.files=transfer.files; input.dispatchEvent(new Event('change'))`);
  console.log('Upload control:', await evaluate("JSON.stringify({file:document.getElementById('upload-file').files[0]?.name,handler:typeof document.getElementById('upload-button').onclick,disabled:document.getElementById('upload-button').disabled,source:document.getElementById('upload-source').value})"));
  await evaluate("document.getElementById('upload-button').click()");
  console.log('Submitted CSV upload from browser UI');
  await until("document.getElementById('upload-status').textContent.includes('1 baris dari Website tersimpan')");
  await evaluate("document.getElementById('run-pipeline').click()");
  await until("!document.getElementById('run-pipeline').disabled && document.getElementById('pipeline-progress').textContent.includes('Selesai')", 360);
  const status = await evaluate("document.getElementById('operation-latest-status').textContent");
  assert.equal(status, 'SUCCESS', 'Dashboard history reports successful live run.');
  const runRows = await evaluate("document.getElementById('operation-run-rows').textContent");
  assert.ok(runRows.includes('SUCCESS'), 'Run history is visible in Dashboard UI.');
  const progress = await evaluate("document.getElementById('pipeline-progress').textContent");
  assert.ok(progress.includes('Selesai'), 'UI displays run completion.');
  console.log(`PASS: UI upload ${orderId} -> live pipeline -> database-backed SUCCESS/history.`);
} finally {
  socket?.close();
  browser?.kill();
  await wait(500);
  if (path.dirname(profile) === path.resolve(tmpdir()) && path.basename(profile).startsWith('arunika-live-browser-')) {
    await rm(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 500 }).catch(() => {});
  }
}
