import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { fromZip, stripCommonFolder } from '../src/read-files.ts';
import { runScan } from '../src/scan.ts';
import { sampleFiles } from '../src/sample.ts';

const f = (path: string, content: string | null = '') => ({ path, content, size: content?.length ?? 5 });

describe('stripCommonFolder', () => {
  it('drops the server-data folder name', () => {
    const out = stripCommonFolder([f('server-data/server.cfg'), f('server-data/resources/a/fxmanifest.lua')]);
    expect(out.map((x) => x.path)).toEqual(['server.cfg', 'resources/a/fxmanifest.lua']);
  });
  it('keeps a lone resource folder (its name is the resource name)', () => {
    const out = stripCommonFolder([f('fishing/fxmanifest.lua'), f('fishing/server.lua')]);
    expect(out.map((x) => x.path)).toEqual(['fishing/fxmanifest.lua', 'fishing/server.lua']);
  });
  it('normalizes backslashes', () => {
    expect(stripCommonFolder([f('a\\b.lua'), f('c.lua')]).map((x) => x.path)).toEqual(['a/b.lua', 'c.lua']);
  });
});

describe('fromZip', () => {
  it('reads text files, lists the rest, skips .git, and scans like the folder', async () => {
    const entries: Record<string, Uint8Array> = {};
    for (const s of sampleFiles()) entries[`my-server/${s.path}`] = s.content === null ? new Uint8Array(1024) : strToU8(s.content);
    entries['my-server/.git/config'] = strToU8('[core]');
    const zip = zipSync(entries);
    const files = await fromZip(new File([zip], 'server.zip'), () => {});

    expect(files.some((x) => x.path.includes('.git'))).toBe(false);
    const css = files.find((x) => x.path === 'resources/[ui]/hud/html/style.css')!;
    expect(css.content).toBeNull();
    expect(css.size).toBe(1024);

    const fromZipReport = runScan(files);
    const direct = runScan(sampleFiles());
    expect(fromZipReport.score).toEqual(direct.score);
    expect(fromZipReport.issues.length).toBe(direct.issues.length);
  });
});
