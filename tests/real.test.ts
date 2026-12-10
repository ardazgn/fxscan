/**
 * Real-world check: the browser engine (in-memory files) must report exactly what the netguard and
 * cfx-lint CLIs report on disk. Opt-in: set FXSCAN_REAL_REPOS to a folder of FiveM resources, e.g.
 *   FXSCAN_REAL_REPOS=/path/to/repos npm test
 * Build both CLIs first (npm run build in ../netguard and ../cfx-lint).
 */
import { describe, expect, it } from 'vitest';
import { readdir, readFile, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, relative } from 'node:path/posix';
import { runScan, type InputFile } from '../src/scan.ts';

// `node:child_process` is stubbed for the browser build (vite.config.ts); load the real one with require.
const { execFileSync } = createRequire(import.meta.url)('child_process') as typeof import('node:child_process');

const root = process.env.FXSCAN_REAL_REPOS?.replace(/\\/g, '/');
// Tests run from the fxscan folder; the CLIs sit next to it.
const projects = join(process.cwd().replace(/\\/g, '/'), '..');

async function readTree(dir: string, out: InputFile[] = []): Promise<InputFile[]> {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, e.name);
    if (e.name === '.git') continue;
    if (e.isDirectory()) await readTree(full, out);
    else if (e.isFile()) {
      const size = (await stat(full)).size;
      const text = /\.(lua|cfg)$/i.test(e.name) && size <= 4 * 1024 * 1024;
      out.push({ path: relative(root!, full), content: text ? await readFile(full, 'utf8') : null, size });
    }
  }
  return out;
}

function cli(tool: string, args: string[]): any {
  try {
    return JSON.parse(execFileSync('node', [join(projects, tool), ...args], { encoding: 'utf8', maxBuffer: 1 << 28 }));
  } catch (e) {
    // Both CLIs exit non-zero when they find problems; the JSON is still on stdout.
    return JSON.parse((e as { stdout: string }).stdout);
  }
}

describe.skipIf(!root)('same results as the CLIs on real resources', () => {
  it('matches netguard and cfx-lint', async () => {
    const files = await readTree(root!);
    const t0 = Date.now();
    const report = runScan(files);
    const ms = Date.now() - t0;

    const ng = cli('netguard/dist/cli.js', [root!, '--format', 'json', '--fail-on', 'none']);
    const lint = cli('cfx-lint/dist/cli.js', [root!, '--format', 'json']);

    const key = (f: { ruleId: string; file: string; line?: number }) => `${f.ruleId}|${f.file}|${f.line ?? 0}`;
    const ngCli = ng.findings.map((f: any) => key(f)).sort();
    const ngWeb = report.issues.filter((i) => i.tool === 'netguard').map(key).sort();
    expect(ngWeb).toEqual(ngCli);

    const lintFindings = lint.findings ?? lint.results ?? lint;
    const lintCli = lintFindings.map((f: any) => key({ ...f, file: relative(root!, String(f.file).replace(/\\/g, '/')) })).sort();
    const lintWeb = report.issues.filter((i) => i.tool === 'cfx-lint').map(key).sort();
    expect(lintWeb).toEqual(lintCli);

    console.log(
      `${files.length} files, ${report.resources} resources, ${report.luaFiles} Lua files: ` +
        `${ngWeb.length} netguard + ${lintWeb.length} cfx-lint findings, score ${report.score.total}, ${ms} ms`,
    );
  }, 300_000);
});
