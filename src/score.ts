/**
 * Server health score, 0-100: up to 70 points for security (netguard), up to 30 for setup (cfx-lint).
 * Every issue costs a share of the points that are left, so the first problems cost the most and a
 * big server with many small warnings does not drop straight to zero.
 */
import type { Issue, Level } from './scan.ts';

export const SECURITY_MAX = 70;
export const SETUP_MAX = 30;

/** Penalty points per issue, by level. */
const SECURITY_COST: Record<Level, number> = { critical: 20, high: 10, medium: 4, low: 1, info: 0 };
const SETUP_COST: Record<Level, number> = { critical: 3, high: 3, medium: 1, low: 1, info: 0 };
/** How fast the points run out: penalty of K leaves about 37% of the points. */
const SECURITY_K = 40;
const SETUP_K = 30;

export type Grade = 'A' | 'B' | 'C' | 'D' | 'F';

export interface Score {
  total: number;
  security: number;
  setup: number;
  grade: Grade;
  label: string;
  counts: Record<Level, number>;
  securityIssues: number;
  setupIssues: number;
}

export function computeScore(issues: Issue[]): Score {
  let secPenalty = 0;
  let setupPenalty = 0;
  const counts: Record<Level, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  let securityIssues = 0;
  let setupIssues = 0;
  for (const i of issues) {
    counts[i.level]++;
    if (i.tool === 'netguard') {
      secPenalty += SECURITY_COST[i.level];
      securityIssues++;
    } else {
      setupPenalty += SETUP_COST[i.level];
      setupIssues++;
    }
  }
  const security = SECURITY_MAX * Math.exp(-secPenalty / SECURITY_K);
  const setup = SETUP_MAX * Math.exp(-setupPenalty / SETUP_K);
  const total = Math.round(security + setup);
  const grade = gradeFor(total);
  return {
    total,
    security: Math.round(security),
    setup: Math.round(setup),
    grade,
    label: LABELS[grade],
    counts,
    securityIssues,
    setupIssues,
  };
}

export function gradeFor(total: number): Grade {
  if (total >= 90) return 'A';
  if (total >= 75) return 'B';
  if (total >= 60) return 'C';
  if (total >= 40) return 'D';
  return 'F';
}

const LABELS: Record<Grade, string> = {
  A: 'Solid',
  B: 'Good, a few things to fix',
  C: 'Needs work',
  D: 'Risky',
  F: 'Open to exploits',
};
