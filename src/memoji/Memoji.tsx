import { useEffect, useRef } from 'react';
import { createEngine, type Engine } from './engine';

/**
 * The portrait in the header. He waves when the page opens and asks to be
 * poked, watches the pointer, and reacts to clicks. Keep clicking and he loses
 * his patience.
 */
export function Memoji() {
  const button = useRef<HTMLButtonElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const status = useRef<HTMLSpanElement>(null);
  const words = useRef<HTMLSpanElement>(null);
  const engine = useRef<Engine | null>(null);

  useEffect(() => {
    let swap = 0;
    const talk = (next: string, clear: boolean) => {
      const line = words.current;
      if (!line) return;
      clearTimeout(swap);
      if (line.dataset.shown === 'true' && line.textContent === next) return;
      // The old words leave before the new ones arrive.
      const wait = line.dataset.shown === 'true' ? 90 : 0;
      line.dataset.shown = 'false';
      if (!next) return;
      swap = window.setTimeout(() => {
        line.textContent = next;
        line.dataset.clear = String(clear);
        line.dataset.shown = 'true';
      }, wait);
    };
    const say = (reaction: string) => {
      // Emptied first, so the same reaction twice is announced twice.
      if (status.current) status.current.textContent = '';
      requestAnimationFrame(() => {
        if (status.current) status.current.textContent = reaction;
      });
    };
    const created = createEngine(canvas.current!, button.current!, say, talk);
    engine.current = created;
    return () => {
      created.destroy();
      clearTimeout(swap);
      engine.current = null;
    };
  }, []);

  return (
    <>
      <button
        ref={button}
        type="button"
        className="memoji"
        aria-label="Say hi to Bharath"
        onPointerEnter={(e) => e.pointerType === 'mouse' && engine.current?.greet()}
        onPointerDown={() => engine.current?.press()}
        onClick={() => engine.current?.click()}
      >
        <canvas ref={canvas} aria-hidden="true" />
        <span ref={words} className="memoji__words" aria-hidden="true" />
      </button>
      <span ref={status} role="status" className="unseen" />
    </>
  );
}
