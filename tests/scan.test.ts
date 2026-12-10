import { describe, expect, it } from 'vitest';
import { runScan, type InputFile } from '../src/scan.ts';
import { sampleFiles } from '../src/sample.ts';
import { computeScore, gradeFor } from '../src/score.ts';

describe('runScan on the sample server', () => {
  const report = runScan(sampleFiles());
  const ids = (tool: string) => report.issues.filter((i) => i.tool === tool).map((i) => i.ruleId);

  it('treats it as a server and finds every resource', () => {
    expect(report.mode).toBe('server');
    expect(report.resources).toBe(5);
  });

  it('finds the fishing exploits with netguard', () => {
    const sec = report.issues.filter((i) => i.tool === 'netguard');
    expect(ids('netguard')).toContain('NG001');
    expect(sec.every((i) => i.resource === 'fishing')).toBe(true);
    expect(sec[0].fix).toBeTruthy();
    expect(sec.some((i) => i.ruleId === 'NG001' && i.file === 'resources/[jobs]/fishing/server.lua')).toBe(true);
  });

  it('finds the setup problems with cfx-lint', () => {
    const lint = ids('cfx-lint');
    expect(lint).toEqual(
      expect.arrayContaining([
        'cfg/missing-resource', // mapmanager
        'cfg/order', // fishing before es_extended
        'cfg/duplicate', // fishing twice
        'manifest/directive-typo', // client_scrpts
        'manifest/missing-file', // html/index.html
        'manifest/missing-fx-version', // garage
        'dependency/missing', // qb-core
      ]),
    );
    const hud = report.issues.find((i) => i.ruleId === 'manifest/directive-typo')!;
    expect(hud.resource).toBe('hud');
    expect(hud.file).toBe('resources/[ui]/hud/fxmanifest.lua');
  });

  it('gives a low score', () => {
    expect(report.score.total).toBeLessThan(60);
    expect(report.score.securityIssues).toBeGreaterThan(0);
  });
});

describe('runScan on other inputs', () => {
  it('scans a single resource folder', () => {
    const files: InputFile[] = [
      { path: 'fxmanifest.lua', content: "fx_version 'cerulean'\ngame 'gta5'\nserver_script 'server.lua'\n", size: 60 },
      { path: 'server.lua', content: "RegisterNetEvent('a:b', function() end)\n", size: 40 },
    ];
    const r = runScan(files);
    expect(r.mode).toBe('resource');
    expect(r.resources).toBe(1);
    expect(r.issues).toEqual([]);
    expect(r.score.total).toBe(100);
    expect(r.netHandlers).toBe(1);
  });

  it('explains when there are no resources', () => {
    const r = runScan([{ path: 'readme.txt', content: null, size: 10 }]);
    expect(r.mode).toBe('none');
    expect(r.notes.join(' ')).toMatch(/no resources found/);
  });

  it('starts clean on every scan', () => {
    runScan(sampleFiles());
    const r = runScan([{ path: 'fxmanifest.lua', content: "fx_version 'cerulean'\ngame 'gta5'\n", size: 30 }]);
    expect(r.resources).toBe(1);
  });
});

describe('score', () => {
  it('is 100 with no issues and drops less for each extra issue', () => {
    expect(computeScore([]).total).toBe(100);
    const high = { tool: 'netguard', level: 'high' } as never;
    const one = computeScore([high]).total;
    const two = computeScore([high, high]).total;
    expect(100 - one).toBeGreaterThan(one - two);
  });
  it('maps totals to grades', () => {
    expect([95, 80, 65, 45, 10].map(gradeFor)).toEqual(['A', 'B', 'C', 'D', 'F']);
  });
});
