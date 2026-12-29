/**
 * Sample subject for the admin look editor when no camera is available:
 * a person on a chroma-green backdrop, drawn procedurally so tuning still
 * works offline.
 */

export const LOOK_SAMPLE_WIDTH = 640;
export const LOOK_SAMPLE_HEIGHT = 480;

let sampleCanvas: HTMLCanvasElement | null = null;

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r1: number,
  r2: number,
  points: number,
  fill: string,
  stroke: string,
): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? r1 : r2;
    const a = (Math.PI / points) * i - Math.PI / 2;
    const x = cx + r * Math.cos(a);
    const y = cy + r * Math.sin(a);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 3;
  ctx.stroke();
}

/** Lazily build and cache the sample subject canvas. */
export function getSampleCanvas(): HTMLCanvasElement {
  if (sampleCanvas) return sampleCanvas;
  const c = document.createElement('canvas');
  c.width = LOOK_SAMPLE_WIDTH;
  c.height = LOOK_SAMPLE_HEIGHT;
  const ctx = c.getContext('2d')!;

  // Chroma backdrop (matches the default key color).
  ctx.fillStyle = '#00b140';
  ctx.fillRect(0, 0, c.width, c.height);

  const cx = c.width / 2;
  // Torso / shirt with a vertical gradient so brightness changes read clearly.
  const shirt = ctx.createLinearGradient(0, c.height * 0.6, 0, c.height);
  shirt.addColorStop(0, '#0ea5e9');
  shirt.addColorStop(1, '#075985');
  ctx.fillStyle = shirt;
  ctx.beginPath();
  ctx.ellipse(cx, c.height * 1.06, c.width * 0.3, c.height * 0.42, 0, Math.PI, 0);
  ctx.fill();
  // Neck + head.
  ctx.fillStyle = '#e8b98a';
  ctx.fillRect(cx - c.width * 0.045, c.height * 0.5, c.width * 0.09, c.height * 0.16);
  ctx.beginPath();
  ctx.ellipse(cx, c.height * 0.38, c.width * 0.115, c.height * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  // Hair.
  ctx.fillStyle = '#3f2a1e';
  ctx.beginPath();
  ctx.ellipse(cx, c.height * 0.3, c.width * 0.12, c.height * 0.11, 0, Math.PI, 0);
  ctx.fill();
  // Face.
  ctx.fillStyle = '#1f2937';
  ctx.beginPath();
  ctx.arc(cx - c.width * 0.045, c.height * 0.37, 5, 0, Math.PI * 2);
  ctx.arc(cx + c.width * 0.045, c.height * 0.37, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#b45309';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, c.height * 0.42, c.width * 0.045, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  // Yellow star badge on the shirt — a non-green prop that must survive keying.
  drawStar(ctx, cx + c.width * 0.16, c.height * 0.8, 26, 11, 5, '#facc15', '#a16207');

  sampleCanvas = c;
  return c;
}
