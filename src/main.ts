import './styles.css';
import { fromDataTransfer, fromFileList } from './read-files.ts';
import { sampleFiles } from './sample.ts';
import type { InputFile, Issue, Level, ScanReport } from './scan.ts';
import { SECURITY_MAX, SETUP_MAX } from './score.ts';
import { drawCard } from './card.ts';
import ScanWorker from './worker.ts?worker';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
const drop = $('#drop');
const status = $('#status');
const statusText = $('#status-text');
const results = $('#results');

let worker: Worker | null = null;
let lastReport: ScanReport | null = null;
let lastSource = '';

// ---------- theme ----------
$('.theme').addEventListener('click', () => {
  const root = document.documentElement;
  const dark = root.dataset.tema ? root.dataset.tema === 'koyu' : matchMedia('(prefers-color-scheme: dark)').matches;
  root.dataset.tema = dark ? 'acik' : 'koyu';
  try {
    localStorage.setItem('tema', root.dataset.tema);
  } catch {
    /* private mode */
  }
});

// ---------- input ----------
const progress = (msg: string) => (statusText.textContent = msg);

async function start(getFiles: () => Promise<InputFile[]>, source: string) {
  showStatus('Reading files...');
  let files: InputFile[];
  try {
    files = await getFiles();
  } catch (e) {
    return showError(`Could not read the files: ${(e as Error).message}`);
  }
  if (files.length === 0) return showError('That looks empty. Pick the folder that holds your resources.');
  const lua = files.filter((f) => f.content !== null).length;
  progress(`Scanning ${lua.toLocaleString()} Lua and cfg files...`);
  lastSource = source;
  scan(files);
}

function scan(files: InputFile[]) {
  worker?.terminate();
  worker = new ScanWorker();
  worker.onmessage = (e: MessageEvent<{ ok: boolean; report?: ScanReport; error?: string }>) => {
    worker?.terminate();
    worker = null;
    if (!e.data.ok || !e.data.report) return showError(`The scan stopped: ${e.data.error}`);
    render(e.data.report);
  };
  worker.onerror = (e) => showError(`The scan stopped: ${e.message}`);
  worker.postMessage({ files });
}

drop.addEventListener('dragover', (e) => {
  e.preventDefault();
  drop.classList.add('over');
});
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => {
  e.preventDefault();
  drop.classList.remove('over');
  if (e.dataTransfer) start(() => fromDataTransfer(e.dataTransfer!, progress), 'your folder');
});
// Dropping anywhere else on the page should not open the file in the tab.
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());

for (const id of ['#pick-folder', '#pick-zip']) {
  const input = $<HTMLInputElement>(id);
  input.addEventListener('change', () => {
    if (input.files?.length) start(() => fromFileList(input.files!, progress), 'your folder');
    input.value = '';
  });
}
$('#sample').addEventListener('click', () => start(async () => sampleFiles(), 'the sample server'));

// ---------- states ----------
function showStatus(msg: string) {
  results.hidden = true;
  status.hidden = false;
  status.classList.remove('error');
  statusText.textContent = msg;
}

function showError(msg: string) {
  status.hidden = false;
  status.classList.add('error');
  statusText.textContent = msg;
}

// ---------- results ----------
const LEVELS: Level[] = ['critical', 'high', 'medium', 'low', 'info'];
const LEVEL_RANK: Record<Level, number> = { critical: 4, high: 3, medium: 2, low: 1, info: 0 };

function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** `code` spans in tool messages -> <code>. */
function fmt(s: string): string {
  return esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');
}

function render(r: ScanReport) {
  lastReport = r;
  status.hidden = true;
  results.hidden = false;
  const s = r.score;
  const sec = r.issues.filter((i) => i.tool === 'netguard');
  const setup = r.issues.filter((i) => i.tool === 'cfx-lint');
  const ring = 2 * Math.PI * 52;

  const summary =
    r.mode === 'none'
      ? `No resources found. ${r.notes.map(esc).join(' ')}`
      : `${r.resources.toLocaleString()} resource${r.resources === 1 ? '' : 's'} · ${r.luaFiles.toLocaleString()} Lua files · ${(
          r.netHandlers + r.callbackHandlers
        ).toLocaleString()} net events and callbacks checked · ${r.mode === 'server' ? 'server mode (with server.cfg)' : 'resource mode'}`;

  results.innerHTML = `
    <div class="score-card grade-${s.grade}">
      <div class="ring">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r="52" class="ring-bg"/>
          <circle cx="60" cy="60" r="52" class="ring-fg" stroke-dasharray="${ring}" stroke-dashoffset="${ring * (1 - s.total / 100)}"/>
        </svg>
        <div class="ring-num"><strong>${s.total}</strong><span>/100</span></div>
      </div>
      <div class="score-text">
        <p class="eyebrow">Server health · ${esc(lastSource)}</p>
        <h2><span class="grade">${s.grade}</span> ${esc(s.label)}</h2>
        <p class="muted">${summary}</p>
        <div class="bars">
          ${bar('Security', s.security, SECURITY_MAX, `${sec.length} issue${sec.length === 1 ? '' : 's'}`)}
          ${bar('Setup', s.setup, SETUP_MAX, `${setup.length} issue${setup.length === 1 ? '' : 's'}`)}
        </div>
        <div class="actions">
          <button class="btn primary" id="dl-card" type="button">Download score card</button>
          <button class="btn" id="copy-sum" type="button">Copy summary</button>
          <button class="btn" id="dl-json" type="button">Export JSON</button>
          <button class="btn ghost" id="again" type="button">Scan another</button>
        </div>
      </div>
    </div>
    ${r.issues.length === 0 && r.mode !== 'none' ? `<p class="clean">No problems found. Nice work.</p>` : ''}
    ${r.issues.length ? `
    <div class="tabs" role="tablist">
      <button role="tab" aria-selected="true" data-tab="sec">Security <span class="n">${sec.length}</span></button>
      <button role="tab" aria-selected="false" data-tab="setup">Setup <span class="n">${setup.length}</span></button>
    </div>
    <div class="panel" data-panel="sec">${sec.length ? groups(sec) : `<p class="clean small">No exploitable net events found.</p>`}</div>
    <div class="panel" data-panel="setup" hidden>${setup.length ? groups(setup) : `<p class="clean small">No setup problems found.</p>`}</div>` : ''}
    ${r.notes.length && r.mode !== 'none' ? `<details class="notes"><summary>${r.notes.length} note${r.notes.length === 1 ? '' : 's'} (files that could not be read)</summary><ul>${r.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></details>` : ''}
  `;

  results.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) =>
    b.addEventListener('click', () => {
      results.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
      results.querySelectorAll<HTMLElement>('[data-panel]').forEach((p) => (p.hidden = p.dataset.panel !== b.dataset.tab));
    }),
  );
  $('#dl-card').addEventListener('click', downloadCard);
  $('#copy-sum').addEventListener('click', copySummary);
  $('#dl-json').addEventListener('click', downloadJson);
  $('#again').addEventListener('click', () => {
    results.hidden = true;
    drop.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  results.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function bar(label: string, value: number, max: number, note: string): string {
  return `<div class="bar"><div class="bar-head"><span>${label}</span><span><strong>${value}</strong>/${max} · ${note}</span></div>
    <div class="bar-track"><div class="bar-fill" style="width:${(value / max) * 100}%"></div></div></div>`;
}

function groups(issues: Issue[]): string {
  const by = new Map<string, Issue[]>();
  for (const i of issues) {
    const key = i.resource || (i.file.endsWith('.cfg') ? 'server.cfg' : 'Other');
    by.set(key, [...(by.get(key) ?? []), i]);
  }
  const worst = (list: Issue[]) => Math.max(...list.map((i) => LEVEL_RANK[i.level]));
  const sorted = [...by.entries()].sort((a, b) => worst(b[1]) - worst(a[1]) || b[1].length - a[1].length || a[0].localeCompare(b[0]));
  return sorted
    .map(([name, list], idx) => {
      list.sort((a, b) => LEVEL_RANK[b.level] - LEVEL_RANK[a.level] || a.file.localeCompare(b.file) || (a.line ?? 0) - (b.line ?? 0));
      const counts = LEVELS.map((l) => [l, list.filter((i) => i.level === l).length] as const).filter(([, n]) => n);
      return `<details class="group" ${idx < 3 ? 'open' : ''}>
        <summary><span class="gname">${esc(name)}</span><span class="gcounts">${counts.map(([l, n]) => `<span class="pill ${l}">${n} ${l}</span>`).join('')}</span></summary>
        <ul class="issues">${list.map(issue).join('')}</ul>
      </details>`;
    })
    .join('');
}

function issue(i: Issue): string {
  const where = `${i.file}${i.line ? `:${i.line}` : ''}`;
  return `<li class="issue">
    <div class="issue-head"><span class="pill ${i.level}">${i.level}</span><span class="rule">${esc(i.ruleId)}</span><span class="title">${fmt(i.title)}</span></div>
    <p class="msg">${fmt(i.message)}</p>
    <p class="where"><code>${esc(where)}</code>${i.confidence ? ` · ${esc(i.confidence)} confidence` : ''}</p>
    ${i.snippet ? `<pre class="snippet"><code>${esc(i.snippet)}</code></pre>` : ''}
    ${i.fix ? `<details class="fix"><summary>How to fix</summary><p>${fmt(i.fix)}</p></details>` : ''}
    <a class="docs" href="${esc(i.docs)}" target="_blank" rel="noopener">About this rule</a>
  </li>`;
}

// ---------- sharing ----------
function summaryText(r: ScanReport): string {
  const s = r.score;
  return `My FiveM server scored ${s.total}/100 (${s.grade}) on the server check: ${s.securityIssues} security issue${s.securityIssues === 1 ? '' : 's'}, ${s.setupIssues} setup issue${s.setupIssues === 1 ? '' : 's'}. Check yours: https://ardaozgun.com/scan`;
}

async function copySummary(e: Event) {
  if (!lastReport) return;
  const btn = e.currentTarget as HTMLButtonElement;
  await navigator.clipboard.writeText(summaryText(lastReport));
  btn.textContent = 'Copied';
  setTimeout(() => (btn.textContent = 'Copy summary'), 1500);
}

function save(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function downloadCard() {
  if (!lastReport) return;
  const canvas = drawCard(lastReport.score);
  canvas.toBlob((b) => b && save(b, `fivem-server-score-${lastReport!.score.total}.png`), 'image/png');
}

function downloadJson() {
  if (!lastReport) return;
  save(new Blob([JSON.stringify(lastReport, null, 2)], { type: 'application/json' }), 'fivem-server-check.json');
}
