/**
 * The shareable score card (1200x630, the link-preview size). It shows only the score and counts:
 * no resource names, files or server details.
 */
import type { Score } from './score.ts';
import { SECURITY_MAX, SETUP_MAX } from './score.ts';

const C = { bg: '#121316', surface: '#1C1E22', text: '#F4F1EA', muted: '#A3A099', border: '#2E3035', accent: '#FF5A2B' };
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export function drawCard(s: Score): HTMLCanvasElement {
  const W = 1200;
  const H = 630;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;

  // Background with the site's dot grid.
  g.fillStyle = C.bg;
  g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(244,241,234,0.06)';
  for (let x = 20; x < W; x += 32) for (let y = 20; y < H; y += 32) {
    g.beginPath();
    g.arc(x, y, 1.8, 0, Math.PI * 2);
    g.fill();
  }

  // Mark, top left.
  g.save();
  g.translate(72, 64);
  g.scale(0.62, 0.62);
  g.lineWidth = 12;
  g.strokeStyle = C.text;
  g.beginPath();
  g.arc(26, 26, 20, 0, Math.PI * 2);
  g.stroke();
  g.stroke(new Path2D('M46 0V32'));
  g.lineJoin = 'round';
  g.stroke(new Path2D('M46 31.99V32A14 14 0 0 0 60 46H86'));
  g.strokeStyle = C.accent;
  g.beginPath();
  g.arc(86, 26, 20, 0, Math.PI * 2);
  g.stroke();
  g.restore();
  g.fillStyle = C.muted;
  g.font = `600 24px ${FONT}`;
  g.fillText('FiveM server check', 160, 92);

  // Score ring.
  const cx = 300;
  const cy = 340;
  const r = 150;
  g.lineWidth = 26;
  g.lineCap = 'round';
  g.strokeStyle = C.border;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.stroke();
  g.strokeStyle = C.accent;
  g.beginPath();
  g.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * s.total) / 100);
  g.stroke();
  g.fillStyle = C.text;
  g.textAlign = 'center';
  g.font = `800 120px ${FONT}`;
  g.fillText(String(s.total), cx, cy + 36);
  g.fillStyle = C.muted;
  g.font = `600 28px ${FONT}`;
  g.fillText('out of 100', cx, cy + 84);
  g.textAlign = 'left';

  // Grade and breakdown.
  const x = 540;
  g.fillStyle = C.accent;
  g.font = `800 96px ${FONT}`;
  g.fillText(s.grade, x, 290);
  g.fillStyle = C.text;
  g.font = `700 48px ${FONT}`;
  fitText(g, s.label, x + 90, 278, W - x - 90 - 60);

  barRow(g, x, 360, 'Security', s.security, SECURITY_MAX, s.securityIssues);
  barRow(g, x, 450, 'Setup', s.setup, SETUP_MAX, s.setupIssues);

  // Footer.
  g.fillStyle = C.accent;
  g.fillRect(0, H - 10, W, 10);
  g.fillStyle = C.muted;
  g.font = `500 24px ${FONT}`;
  g.fillText('Checked with netguard + cfx-lint', 72, H - 50);
  g.textAlign = 'right';
  g.fillStyle = C.text;
  g.font = `700 26px ${FONT}`;
  g.fillText('ardaozgun.com/scan', W - 72, H - 50);
  g.textAlign = 'left';
  return canvas;
}

function barRow(g: CanvasRenderingContext2D, x: number, y: number, label: string, value: number, max: number, issues: number) {
  const w = 560;
  g.fillStyle = C.text;
  g.font = `700 28px ${FONT}`;
  g.fillText(label, x, y);
  g.textAlign = 'right';
  g.fillStyle = C.muted;
  g.font = `500 26px ${FONT}`;
  g.fillText(`${value}/${max} · ${issues} issue${issues === 1 ? '' : 's'}`, x + w, y);
  g.textAlign = 'left';
  roundRect(g, x, y + 18, w, 16, C.border);
  roundRect(g, x, y + 18, Math.max(16, (w * value) / max), 16, C.accent);
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  g.fillStyle = color;
  g.beginPath();
  g.roundRect(x, y, w, h, h / 2);
  g.fill();
}

function fitText(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number) {
  let size = 48;
  while (g.measureText(text).width > maxW && size > 26) {
    size -= 2;
    g.font = `700 ${size}px ${FONT}`;
  }
  g.fillText(text, x, y);
}
