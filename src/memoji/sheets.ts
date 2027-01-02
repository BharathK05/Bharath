import data from './sheets.json';

/**
 * The frames made by tools/build_memoji.py. Positions are in art pixels: the
 * original portrait is 331 x 439 and its bottom edge rests on the rule.
 */

type Sheet = { columns: number; w: number; h: number; x: number; y: number };
/** `front` is when a clip that starts turned away has come round to face forward. */
type Clip = Sheet & { times: number[]; peak: number; front: number };
export type ClipName = keyof typeof data.clips;

export const ART = { width: data.art[0], height: data.art[1] };

/** How much faster than built the clips play. */
const PACE = 1.35;
export const CLIPS = Object.fromEntries(
  Object.entries(data.clips).map(([name, clip]) => [name, { ...clip, times: clip.times.map((t) => t / PACE), front: clip.front / PACE }]),
) as Record<ClipName, Clip>;
const [COLUMNS, ROWS] = data.grid;

/** How far any frame reaches beyond the portrait, as a share of its width. */
const all: Sheet[] = [data.gaze, ...Object.values(data.clips)];
export const REACH = {
  left: Math.max(0, ...all.map((s) => -s.x)) / ART.width,
  right: Math.max(0, ...all.map((s) => s.x + s.w / data.scale - ART.width)) / ART.width,
  top: Math.max(0, ...all.map((s) => -s.y)) / ART.width,
};

export async function load(name: ClipName | 'still' | 'gaze') {
  const image = new Image();
  image.src = `/memoji/${name}.avif`;
  await image.decode();
  return image;
}

type Ctx = CanvasRenderingContext2D;

function frame(ctx: Ctx, image: HTMLImageElement, sheet: Sheet, index: number, alpha = 1) {
  if (alpha <= 0.01) return;
  const { columns, w, h, x, y } = sheet;
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.drawImage(
    image,
    (index % columns) * (w + data.gap), Math.floor(index / columns) * (h + data.gap), w, h,
    x, y, w / data.scale, h / data.scale,
  );
  ctx.globalAlpha = 1;
}

/** Mixes two frames with the stronger one underneath, so no outline is left over. */
function mix(ctx: Ctx, image: HTMLImageElement, sheet: Sheet, a: number, b: number, amount: number) {
  const [under, over, rest] = amount < 0.5 ? [a, b, amount] : [b, a, 1 - amount];
  frame(ctx, image, sheet, under);
  frame(ctx, image, sheet, over, rest);
}

export function drawStill(ctx: Ctx, image: HTMLImageElement) {
  frame(ctx, image, data.still, 0);
}

/** The head turned towards x, y, each from -1 to 1. */
export function drawGaze(ctx: Ctx, image: HTMLImageElement, x: number, y: number) {
  const place = (v: number, count: number) => ((Math.min(1, Math.max(-1, v)) + 1) / 2) * (count - 1);
  const column = place(x, COLUMNS);
  const row = Math.round(place(y, ROWS)) * COLUMNS;
  const left = Math.min(COLUMNS - 2, Math.floor(column));
  // Neighbouring turns are about a pixel apart, so mixing them reads as motion.
  mix(ctx, image, data.gaze, row + left, row + left + 1, column - left);
}

/** A moment of a clip, in ms from its start. */
export function drawClip(ctx: Ctx, image: HTMLImageElement, clip: Clip, ms: number) {
  const { times } = clip;
  const last = times.length - 1;
  let i = 0;
  while (i < last && times[i + 1] <= ms) i++;
  if (i === last) return frame(ctx, image, clip, i);
  // Show each frame cleanly, then slip into the next: a long mix would show two hands.
  const through = (ms - times[i]) / (times[i + 1] - times[i]);
  mix(ctx, image, clip, i, i + 1, Math.max(0, (through - 0.6) / 0.4));
}

export const lengthOf = (name: ClipName) => CLIPS[name].times[CLIPS[name].times.length - 1];
