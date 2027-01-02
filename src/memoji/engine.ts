import { ART, CLIPS, REACH, drawClip, drawGaze, drawStill, lengthOf, load, type ClipName } from './sheets';

/** Values that spring: [seconds to respond, damping]. Below 1 overshoots a little. */
const FEEL = {
  gazeX: [0.34, 0.86],
  gazeY: [0.34, 0.86],
  /** How far he has sunk behind the rule, in art pixels. */
  sink: [0.36, 0.8],
  squash: [0.26, 0.42],
  shake: [0.16, 0.5],
} as const;
type Key = keyof typeof FEEL;
const KEYS = Object.keys(FEEL) as Key[];

const HIDDEN = 470;
const PEEKING = 186;
/** How long he takes to fade in when the page opens; matches styles.css. */
const ARRIVAL = 700;
/** One look dissolves into the next over this long. */
const DISSOLVE = 110;

/** He notices the pointer this close to the text, in px, and not out in the margins. */
const NEAR = 40;

const PLAYFUL = [
  { clip: 'wink', words: 'hey!' },
  { clip: 'laugh', words: 'that tickles!' },
  { clip: 'gasp', words: 'whoa!' },
] as const;

/**
 * How many taps within the last WINDOW it takes. Fewer than ANNOYED_AT plays the
 * next of the PLAYFUL reactions.
 */
const WINDOW = 5000;
const ANNOYED_AT = 4;
const ANGRY_AT = 5;
const HIDES_AT = 8;

type Step = {
  clip: ClipName;
  reverse?: boolean;
  /** Skip this much of the start, in ms. */
  from?: number;
  /** Stay on the final frame for this long. */
  hold?: number;
  onStart?: () => void;
};

export type Engine = { greet: () => void; press: () => void; click: () => void; destroy: () => void };

/**
 * `say` describes each reaction for people who cannot see it. `talk` sets the few
 * words beside his head, which invite a poke and then follow his mood; `clear`
 * moves them out past his waving hand.
 */
export function createEngine(
  canvas: HTMLCanvasElement,
  anchor: HTMLElement,
  say: (reaction: string) => void,
  talk: (words: string, clear: boolean) => void,
): Engine {
  const ctx = canvas.getContext('2d')!;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const touch = matchMedia('(hover: none)');
  const content = anchor.closest('main') ?? document.body;
  const abort = new AbortController();
  const { signal } = abort;

  const now: Record<Key, number> = { gazeX: 0, gazeY: 0, sink: 0, squash: 0, shake: 0 };
  const speed: Record<Key, number> = { gazeX: 0, gazeY: 0, sink: 0, squash: 0, shake: 0 };
  let sinkTo = 0;
  let shakeUntil = 0;

  let still: HTMLImageElement | null = null;
  let gaze: HTMLImageElement | null = null;
  const clips = new Map<ClipName, Promise<HTMLImageElement>>();

  /** What is on screen: a clip, or the head following the pointer. */
  let playing: { step: Step; image: HTMLImageElement; start: number; end: number } | null = null;
  let rest: Step[] = [];
  let whenDone: (() => void) | null = null;
  let turn = 0;
  /** A reaction has been asked for and its frames are still downloading. */
  let waiting = false;
  let holdTimer = 0;
  let hushTimer = 0;
  const ghost = document.createElement('canvas');
  let ghostStart = -Infinity;

  let pointer: { x: number; y: number } | null = null;
  let glance: { x: number; y: number } | null = null;
  let frame = 0;
  let last = 0;
  let visible = true;
  const timers = new Set<number>();
  let lifeTimer = 0;
  let pointerTimer = 0;

  let taps: number[] = [];
  let playful = 0;
  let hiding = false;
  let pokes = 0;
  let encouraged = false;
  let greetedAt = -Infinity;

  const later = (ms: number, run: () => void) => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      run();
    }, ms);
    timers.add(id);
  };

  const wake = () => {
    if (frame || !visible || !still) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  };

  const fetchClip = (name: ClipName) => {
    let image = clips.get(name);
    if (!image) {
      image = load(name);
      // A failed download may be tried again on the next click.
      image.catch(() => clips.delete(name));
      clips.set(name, image);
    }
    return image;
  };

  // ------------------------------------------------------------- where to look

  const aim = () => {
    if (reduced.matches || playing) return { x: 0, y: 0 };
    if (glance) return glance;
    if (!pointer) return { x: 0, y: 0 };
    const box = anchor.getBoundingClientRect();
    const dx = pointer.x - (box.left + box.width / 2);
    const dy = pointer.y - (box.top + box.height / 2);
    // As if the pointer were on a sheet of glass a little in front of him.
    const reach = Math.hypot(dx, dy, 150);
    return { x: dx / reach, y: dy / reach };
  };

  // ------------------------------------------------------------------- drawing

  const draw = (time: number) => {
    const size = anchor.offsetWidth;
    if (!size) return;
    const pad = { left: Math.ceil(REACH.left * size) + 6, right: Math.ceil(REACH.right * size) + 6, top: Math.ceil(REACH.top * size) + 8 };
    const width = size + pad.left + pad.right;
    const height = anchor.offsetHeight + pad.top;
    // At least 2x, so the small figure stays smooth on ordinary screens.
    const density = Math.min(3, Math.max(2, devicePixelRatio));
    const w = Math.round(width * density);
    const h = Math.round(height * density);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      canvas.style.cssText = `left:${-pad.left}px;width:${width}px;height:${height}px`;
      ghostStart = -Infinity;
    }

    const scale = (size / ART.width) * density;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingQuality = 'high';
    ctx.setTransform(scale, 0, 0, scale, pad.left * density, h - ART.height * scale);
    ctx.translate(ART.width / 2 + now.shake, ART.height + now.sink);
    ctx.scale(1 + now.squash * 0.5, 1 - now.squash);
    ctx.translate(-ART.width / 2, -ART.height);

    if (playing) {
      const { step, image, start } = playing;
      const clip = CLIPS[step.clip];
      const length = lengthOf(step.clip);
      const at = Math.min(length, Math.max(0, time - start));
      drawClip(ctx, image, clip, reduced.matches ? clip.times[clip.peak] : step.reverse ? length - at : at);
    } else if (gaze) drawGaze(ctx, gaze, now.gazeX, now.gazeY);
    else if (still) drawStill(ctx, still);

    const left = 1 - (time - ghostStart) / DISSOLVE;
    if (left > 0 && ghost.width === w) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = left;
      ctx.drawImage(ghost, 0, 0);
      ctx.globalAlpha = 1;
    }
  };

  /** Keeps the picture on screen now, to fade out over whatever comes next. */
  const dissolve = () => {
    if (!canvas.width) return;
    ghost.width = canvas.width;
    ghost.height = canvas.height;
    ghost.getContext('2d')!.drawImage(canvas, 0, 0);
    ghostStart = performance.now();
  };

  function tick(time: number) {
    frame = 0;
    const elapsed = Math.min(0.05, Math.max(0, (time - last) / 1000));
    last = time;
    if (playing && time >= playing.end) next();

    const look = aim();
    const trembling = time < shakeUntil && !reduced.matches;
    const goal: Record<Key, number> = {
      gazeX: look.x,
      gazeY: look.y,
      sink: reduced.matches ? 0 : sinkTo,
      squash: 0,
      shake: trembling ? Math.sin((shakeUntil - time) * 0.056) * 9 * Math.min(1, (shakeUntil - time) / 500) : 0,
    };
    const acting = playing !== null && !reduced.matches && time - playing.start < lengthOf(playing.step.clip);
    let moving = trembling || acting || time - ghostStart < DISSOLVE;
    const n = Math.max(1, Math.ceil(elapsed / 0.004));
    const dt = elapsed / n;
    for (const key of KEYS) {
      const [response, damping] = FEEL[key];
      const omega = (2 * Math.PI) / response;
      for (let i = 0; i < n; i++) {
        speed[key] += (omega * omega * (goal[key] - now[key]) - 2 * damping * omega * speed[key]) * dt;
        now[key] += speed[key] * dt;
      }
      const fine = key === 'sink' || key === 'shake' ? 0.2 : 0.002;
      if (Math.abs(goal[key] - now[key]) < fine && Math.abs(speed[key]) < fine * 10) {
        now[key] = goal[key];
        speed[key] = 0;
      } else moving = true;
    }

    draw(time);
    if (moving && visible) frame ||= requestAnimationFrame(tick);
    else if (playing && playing.end !== Infinity) {
      // Nothing moves while a pose is held, so sleep until it ends.
      clearTimeout(holdTimer);
      holdTimer = window.setTimeout(wake, Math.max(0, playing.end - performance.now()) + 1);
    }
  }

  // ------------------------------------------------------------------- playing

  /** Plays clips one after another, replacing whatever was playing. */
  const play = (steps: Step[], done: (() => void) | null = null) => {
    rest = steps;
    whenDone = done;
    next();
  };

  /** Starts the next clip, or goes back to following the pointer. */
  function next() {
    const step = rest.shift();
    const mine = ++turn;
    waiting = step !== undefined;
    if (!step) {
      if (playing) {
        dissolve();
        playing = null;
        // Every clip ends facing forward, so the head turns away from there.
        now.gazeX = now.gazeY = speed.gazeX = speed.gazeY = 0;
      }
      const done = whenDone;
      whenDone = null;
      done?.();
      return wake();
    }
    // Hold the current frame until the next clip has arrived.
    if (playing) playing.end = Infinity;
    fetchClip(step.clip).then(
      (image) => {
        if (mine !== turn || signal.aborted) return;
        waiting = false;
        dissolve();
        glance = null;
        const start = performance.now() - (reduced.matches ? 0 : (step.from ?? 0));
        const length = reduced.matches ? 1300 : lengthOf(step.clip);
        playing = { step, image, start, end: start + length + (step.hold ?? 0) };
        step.onStart?.();
        wake();
      },
      () => mine === turn && next(),
    );
  }

  /** True while `clip` is on screen; keeps it there for at least `ms` more. */
  const linger = (clip: ClipName, ms: number) => {
    if (playing?.step.clip !== clip || playing.step.reverse || playing.end === Infinity) return false;
    playing.end = Math.max(playing.end, performance.now() + ms);
    return true;
  };

  const turnedAway = () =>
    playing?.step.clip === 'annoyed' &&
    !playing.step.reverse &&
    performance.now() - playing.start > lengthOf('annoyed') * 0.8;

  const shake = () => (shakeUntil = performance.now() + 900);

  const recentTaps = () => {
    const since = performance.now() - WINDOW;
    taps = taps.filter((time) => time > since);
    return taps.length;
  };

  const busy = () => hiding || waiting || rest.length > 0 || (playing !== null && playing.step.clip !== 'blink');

  const hop = () => {
    if (reduced.matches) return;
    speed.squash += 2.2;
    wake();
  };

  const speak = (words: string, clear = false) => {
    clearTimeout(hushTimer);
    talk(words, clear);
  };

  /** Says something that fades by itself, unless he says something else first. */
  const mention = (words: string) => {
    speak(words);
    hushTimer = window.setTimeout(speak, 2400, '');
  };

  /** After a reaction: invite the first poke, encourage a second, then keep quiet. */
  const settle = () => {
    if (pokes === 0) {
      speak('poke me!');
      hop();
    } else if (!encouraged) {
      encouraged = true;
      mention('again?');
    } else speak('');
  };

  const greet = () => {
    if (busy() || recentTaps() > 0 || performance.now() - greetedAt < 6000) return;
    greetedAt = performance.now();
    play([{ clip: 'wave', onStart: () => speak('hi!', true) }], settle);
  };

  const hide = () => {
    // Poking him while he peeks sends him down again.
    timers.forEach(clearTimeout);
    timers.clear();
    glance = null;
    hiding = true;
    sinkTo = HIDDEN;
    wake();
    later(450, () => play([]));
    later(1100, () => {
      sinkTo = PEEKING;
      speak('is it safe?');
      wake();
    });
    later(2900, () => {
      sinkTo = 0;
      taps = [];
      hiding = false;
      mention('truce?');
      wake();
    });
  };

  const click = () => {
    pokes++;
    taps.push(performance.now());
    const count = recentTaps();
    if ((hiding || count >= HIDES_AT) && !reduced.matches) {
      say('Bharath hides');
      speak('');
      hide();
    } else if (count >= ANGRY_AT) {
      say('Bharath is angry');
      speak('stop it!');
      if (linger('angry', 1700)) shake();
      else {
        // The clip opens turned away, where being annoyed leaves him. From anywhere
        // else he is facing forward already, so it starts once he has come round.
        const from = turnedAway() ? 0 : CLIPS.angry.front;
        play([{ clip: 'angry', from, hold: 900 }, { clip: 'calm', onStart: () => speak('') }], settle);
      }
    } else if (count >= ANNOYED_AT) {
      say('Bharath is getting annoyed');
      speak('okay, enough!');
      if (!linger('annoyed', 1100)) {
        play([{ clip: 'annoyed', hold: 1000 }, { clip: 'annoyed', reverse: true, onStart: () => speak('') }], settle);
      }
    } else {
      const { clip, words } = PLAYFUL[playful++ % PLAYFUL.length];
      say(`Bharath ${clip}s`);
      speak(words);
      play([{ clip }], settle);
    }
  };

  // --------------------------------------------------------------- idle moments

  /** Every few seconds he blinks or, on touch screens, looks about. */
  const live = () => {
    lifeTimer = window.setTimeout(() => {
      if (!document.hidden && visible && !busy() && !reduced.matches) {
        const ahead = Math.abs(now.gazeX) < 0.3 && Math.abs(now.gazeY) < 0.35;
        if (touch.matches && !pointer && Math.random() < 0.4) {
          // Mostly towards the text, whichever side of it he stands on.
          const [him, text] = [anchor, content].map((e) => e.getBoundingClientRect());
          const inward = him.left + him.width / 2 < text.left + text.width / 2 ? 1 : -1;
          glance = { x: inward * (Math.random() < 0.7 ? 0.7 : -0.6), y: Math.random() * 0.9 - 0.2 };
          wake();
          later(1100, () => {
            glance = null;
            wake();
          });
        } else if (ahead) play([{ clip: 'blink' }]);
      }
      live();
    }, 2400 + Math.random() * 3600);
  };

  const track = (e: PointerEvent) => {
    clearTimeout(pointerTimer);
    const box = content.getBoundingClientRect();
    const near =
      e.clientX > box.left - NEAR && e.clientX < box.right + NEAR && e.clientY > box.top && e.clientY < box.bottom;
    if (!near) return lose();
    pointer = { x: e.clientX, y: e.clientY };
    glance = null;
    // A lifted finger leaves nothing to look at, so his eyes drift back.
    if (e.pointerType !== 'mouse') pointerTimer = window.setTimeout(lose, 1600);
    wake();
  };
  const lose = () => {
    if (!pointer) return;
    pointer = null;
    wake();
  };
  addEventListener('pointermove', track, { passive: true, signal });
  addEventListener('pointerdown', track, { passive: true, signal });
  // Touch also "leaves" when a finger lifts; the timer above handles that.
  document.documentElement.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && lose(), { signal });
  addEventListener('blur', lose, { signal });
  addEventListener('scroll', wake, { passive: true, signal });
  addEventListener('resize', wake, { signal });
  reduced.addEventListener('change', wake, { signal });

  // Redraw at the right density when the window moves to another screen.
  const watchDensity = () => {
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener(
      'change',
      () => {
        wake();
        watchDensity();
      },
      { once: true, signal },
    );
  };
  watchDensity();

  const watcher = new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting;
    wake();
  });
  watcher.observe(anchor);

  // One small picture first, then the head turns, then the reactions, so the
  // page itself never waits for them.
  const start = async () => {
    still = await load('still');
    if (signal.aborted) return;
    draw(performance.now());
    anchor.dataset.ready = '';
    const arrived = performance.now() + ARRIVAL;
    live();
    // A failed download only costs that one thing; clips are tried again on use.
    gaze = await load('gaze').catch(() => null);
    if (signal.aborted) return;
    // He introduces himself, unless someone got to him first.
    later(Math.max(0, arrived - performance.now()), () => {
      if (pokes > 0) return;
      if (reduced.matches) settle();
      else greet();
    });
    for (const name of Object.keys(CLIPS) as ClipName[]) {
      if (signal.aborted) return;
      wake();
      await fetchClip(name).catch(() => null);
    }
  };
  start().catch(() => {
    // Without his picture the header simply shows the name.
    if (!signal.aborted) anchor.hidden = true;
  });

  return {
    greet,
    click,
    press: hop,
    destroy: () => {
      abort.abort();
      delete anchor.dataset.ready;
      watcher.disconnect();
      cancelAnimationFrame(frame);
      timers.forEach(clearTimeout);
      clearTimeout(lifeTimer);
      clearTimeout(holdTimer);
      clearTimeout(hushTimer);
      clearTimeout(pointerTimer);
    },
  };
}
