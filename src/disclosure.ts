import { useState } from 'react';
import { flushSync } from 'react-dom';

/**
 * Opening and closing rows.
 *
 * The page takes its final layout at once. Everything that moved is then sprung
 * from where it was on screen to where it now belongs, using transform and
 * clip-path only, so no layout happens while it is moving. A click halfway
 * through picks up every position and speed as they are and carries on.
 */

/** A critically damped spring: quick to respond, no overshoot. */
const RESPONSE = 0.3;
const OMEGA = (2 * Math.PI) / RESPONSE;
const SECONDS = 0.45;
const FRAMES = 60;

type Motion = { from: number; speed: number; animation: Animation };
const motions = new WeakMap<Element, Motion>();

const offsetAt = ({ from, speed }: Motion, t: number) => (from + (speed + OMEGA * from) * t) * Math.exp(-OMEGA * t);
const speedAt = ({ from, speed }: Motion, t: number) =>
  (speed - OMEGA * (speed + OMEGA * from) * t) * Math.exp(-OMEGA * t);

/** The distance still to travel and the current speed, both 0 at rest. */
function progress(element: Element) {
  const motion = motions.get(element);
  if (!motion) return { offset: 0, speed: 0 };
  const t = Number(motion.animation.currentTime ?? 0) / 1000;
  return { offset: offsetAt(motion, t), speed: speedAt(motion, t) };
}

function halt(element: Element) {
  motions.get(element)?.animation.cancel();
  motions.delete(element);
}

function spring(
  element: Element,
  from: number,
  speed: number,
  frame: (offset: number) => Keyframe,
  onRest?: () => void,
) {
  if (Math.abs(from) < 0.5 && Math.abs(speed) < 5) return onRest?.();
  const motion = { from, speed } as Motion;
  const frames = Array.from({ length: FRAMES + 1 }, (_, i) =>
    frame(i === FRAMES ? 0 : offsetAt(motion, (i / FRAMES) * SECONDS)),
  );
  motion.animation = element.animate(frames, { duration: SECONDS * 1000 });
  motion.animation.onfinish = () => {
    motions.delete(element);
    onRest?.();
  };
  motions.set(element, motion);
}

function rearrange(row: HTMLElement, change: () => void) {
  const page = row.closest('main')!;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rowTop = row.getBoundingClientRect().top;

  const blocks = [...page.querySelectorAll('[data-block]')].map((element) => ({
    element,
    top: element.getBoundingClientRect().top,
    speed: progress(element).speed,
  }));
  const folds = [...page.querySelectorAll<HTMLElement>('.fold')].map((fold) => {
    const body = fold.firstElementChild as HTMLElement;
    const { offset, speed } = progress(body);
    const rest = fold.dataset.open === 'true' ? body.offsetHeight : 0;
    return { fold, body, shown: rest + offset, speed };
  });

  change();
  blocks.forEach(({ element }) => halt(element));
  folds.forEach(({ fold, body }) => {
    halt(body);
    delete fold.dataset.moving;
  });

  // Keep the clicked row under the pointer when something above it closes.
  scrollBy({ top: row.getBoundingClientRect().top - rowTop, behavior: 'instant' });
  if (calm) return;

  const tops = blocks.map(({ element }) => element.getBoundingClientRect().top);
  blocks.forEach(({ element, top, speed }, i) =>
    spring(element, top - tops[i], speed, (y) => ({ transform: `translateY(${y}px)` })),
  );
  for (const { fold, body, shown, speed } of folds) {
    const height = body.offsetHeight;
    const rest = fold.dataset.open === 'true' ? height : 0;
    if (shown === rest && speed === 0) continue;
    fold.dataset.moving = '';
    spring(
      body,
      shown - rest,
      speed,
      // The sides stay open so focus rings are not cut off.
      (offset) => ({ clipPath: `inset(0 -8px ${height - rest - offset}px -8px)` }),
      () => delete fold.dataset.moving,
    );
  }
}

export type Disclosure = { open: boolean; onToggle: (row: HTMLElement) => void };

/** Only one row is open at a time. */
export function useSingleOpen() {
  const [openRow, setOpenRow] = useState<string | null>(null);
  return (name: string): Disclosure => ({
    open: openRow === name,
    onToggle: (row) => rearrange(row, () => flushSync(() => setOpenRow(openRow === name ? null : name))),
  });
}
