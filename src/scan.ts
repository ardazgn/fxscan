/**
 * Runs netguard (security) and cfx-lint (setup) over files held in memory and merges the results.
 * Runs in a Web Worker in the page, and in Node for the tests (with the same fs/path stand-ins).
 */
// The same module netguard and cfx-lint get for `node:fs` (see vite.config.ts).
import { addFile, resetFs } from './shims/fs.ts';
import { scanSources, type VirtualFile } from '../../netguard/src/scanner.ts';
import { buildFrameworkSet } from '../../netguard/src/frameworks.ts';
import { RULES_BY_ID as NG_RULES } from '../../netguard/src/rules.ts';
import { lint } from '../../cfx-lint/src/linter.ts';
import { ConfigError } from '../../cfx-lint/src/config.ts';
import { RULE_MAP as LINT_RULES } from '../../cfx-lint/src/rules.ts';
import { computeScore, type Score } from './score.ts';

export const ROOT = '/server';

export interface InputFile {
  /** Path relative to the dropped folder, forward slashes. */
  path: string;
  /** Text content, or null for files that are only listed. */
  content: string | null;
  size: number;
}

export type Tool = 'netguard' | 'cfx-lint';
/** One scale for both tools: netguard critical/high/medium/low, cfx-lint error -> high, warn -> low. */
export type Level = 'critical' | 'high' | 'medium' | 'low' | 'info';

export interface Issue {
  tool: Tool;
  ruleId: string;
  /** Short rule name, e.g. "Net event passes client-controlled value into a reward function". */
  title: string;
  level: Level;
  /** The tool's own severity word (error, warn, high...). */
  toolSeverity: string;
  message: string;
  fix?: string;
  /** Path relative to the dropped folder. */
  file: string;
  line?: number;
  column?: number;
  snippet?: string;
  event?: string;
  confidence?: string;
  /** Resource the issue belongs to ("" for server-wide issues such as server.cfg). */
  resource: string;
  docs: string;
}

export interface ScanReport {
  mode: 'server' | 'resource' | 'none';
  resources: number;
  luaFiles: number;
  netHandlers: number;
  callbackHandlers: number;
  issues: Issue[];
  /** Files netguard could not parse, and other notes. */
  notes: string[];
  score: Score;
  durationMs: number;
}

type RawFramework = Parameters<typeof buildFrameworkSet>[0][number];
const rawFrameworks = Object.values(
  import.meta.glob<RawFramework>('../../netguard/data/frameworks/*.json', { eager: true, import: 'default' }),
);
let frameworks: ReturnType<typeof buildFrameworkSet> | null = null;

const NG_IGNORED = /(^|\/)(node_modules|\.git|\.github)\/|\.min\.lua$/i;
const MAX_LUA_BYTES = 4 * 1024 * 1024;

const NG_LEVEL: Record<string, Level> = { critical: 'critical', high: 'high', medium: 'medium', low: 'low' };
const LINT_LEVEL: Record<string, Level> = { error: 'high', warn: 'low', info: 'info' };

export function runScan(files: InputFile[]): ScanReport {
  const started = Date.now();
  resetFs();
  for (const f of files) addFile(`${ROOT}/${f.path}`, f.content, f.size);

  const notes: string[] = [];
  const issues: Issue[] = [];

  // Setup: cfx-lint over the whole folder.
  let mode: ScanReport['mode'] = 'none';
  let resourceDirs: { name: string; dir: string }[] = [];
  try {
    const res = lint(ROOT);
    mode = res.mode;
    resourceDirs = res.resources.map((r) => ({ name: r.name, dir: rel(r.dir) })).sort((a, b) => b.dir.length - a.dir.length);
    for (const f of res.findings) {
      const meta = LINT_RULES.get(f.ruleId);
      issues.push({
        tool: 'cfx-lint',
        ruleId: f.ruleId,
        title: meta?.description ?? f.ruleId,
        level: LINT_LEVEL[f.severity] ?? 'low',
        toolSeverity: f.severity,
        message: f.message,
        file: rel(f.file),
        line: f.line,
        column: f.column,
        resource: f.resource ?? '',
        docs: 'https://github.com/ardazgn/cfx-lint#rules',
      });
    }
  } catch (e) {
    if (e instanceof ConfigError) notes.push(e.message.replace(ROOT, 'the folder'));
    else notes.push(`cfx-lint stopped: ${(e as Error).message}`);
  }

  // Security: netguard over every Lua file.
  const lua: VirtualFile[] = files
    .filter((f) => f.content !== null && /\.lua$/i.test(f.path) && !NG_IGNORED.test(f.path) && f.size <= MAX_LUA_BYTES)
    .map((f) => ({ path: f.path, source: f.content! }));
  frameworks ??= buildFrameworkSet(rawFrameworks);
  const ng = scanSources(lua, { frameworks });
  for (const f of ng.findings) {
    const meta = NG_RULES[f.ruleId];
    issues.push({
      tool: 'netguard',
      ruleId: f.ruleId,
      title: meta?.title ?? f.ruleId,
      level: NG_LEVEL[f.severity] ?? 'low',
      toolSeverity: f.severity,
      message: f.message,
      fix: f.fix,
      file: f.file,
      line: f.line,
      column: f.column,
      snippet: f.snippet,
      event: f.event,
      confidence: f.confidence,
      resource: resourceOf(f.file, resourceDirs),
      docs: 'https://github.com/ardazgn/netguard#rules',
    });
  }
  for (const w of ng.warnings) notes.push(`Could not read ${w.file}:${w.line}: ${w.message}`);

  // Fill in the resource for cfx-lint issues that have none but sit inside one.
  for (const i of issues) if (!i.resource) i.resource = resourceOf(i.file, resourceDirs);

  return {
    mode,
    resources: resourceDirs.length,
    luaFiles: ng.stats.filesScanned,
    netHandlers: ng.stats.netHandlers,
    callbackHandlers: ng.stats.callbackHandlers,
    issues,
    notes,
    score: computeScore(issues),
    durationMs: Date.now() - started,
  };
}

function rel(abs: string): string {
  const p = abs.replace(/\\/g, '/');
  return p === ROOT ? '.' : p.startsWith(ROOT + '/') ? p.slice(ROOT.length + 1) : p;
}

function resourceOf(file: string, dirs: { name: string; dir: string }[]): string {
  for (const d of dirs) if (d.dir === '.' || file === d.dir || file.startsWith(d.dir + '/')) return d.name;
  return '';
}
