import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";

/** How long the number takes to reach a new level, and the points to leave. The second is also in index.css. */
const COUNT_MS = 700;
const FLOAT_MS = 1200;
const still = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

interface Move {
  /** Another one each time: the points start again. */
  id: number;
  points: number;
  /** Where the number is, in the block that holds the row. */
  left: number;
  top: number;
}

/** A level that counts up or down to its new value. `onMove`: told of the points, and of the number they come from. */
export function Level({ value, onMove }: { value: number; onMove?: (points: number, from: HTMLElement) => void }) {
  const [shown, setShown] = useState(value);
  const el = useRef<HTMLSpanElement>(null);
  const last = useRef(value);
  const move = useRef(onMove);
  move.current = onMove;
  useLayoutEffect(() => {
    const from = last.current;
    last.current = value;
    if (from === value) return;
    if (!move.current || still()) setShown(value);
    if (!move.current) return;
    move.current(value - from, el.current!);
    if (still()) return;
    let frame = 0;
    let start: number | null = null;
    const step = (now: number) => {
      const part = Math.min(1, (now - (start ??= now)) / COUNT_MS);
      setShown(Math.round(from + (value - from) * (1 - (1 - part) ** 3)));
      if (part < 1) frame = window.requestAnimationFrame(step);
    };
    frame = window.requestAnimationFrame(step);
    // A hidden page has no frames: the number is right all the same.
    const end = setTimeout(() => {
      window.cancelAnimationFrame(frame);
      setShown(value);
    }, COUNT_MS + 100);
    return () => {
      window.cancelAnimationFrame(frame);
      clearTimeout(end);
    };
  }, [value]);
  return <span ref={el} className="font-mono text-content">{shown}</span>;
}

/** The points of a round, green and up when they are won, red and down when they are lost. The answer says them in words. */
function MovedPoints({ move, onEnd }: { move: Move; onEnd: () => void }) {
  const end = useRef(onEnd);
  end.current = onEnd;
  useEffect(() => {
    const t = setTimeout(() => end.current(), FLOAT_MS);
    return () => clearTimeout(t);
  }, [move.id]);
  const won = move.points > 0;
  return (
    <span
      aria-hidden
      data-moved={won ? "won" : "lost"}
      style={{ left: move.left, top: move.top }}
      className={`pointer-events-none absolute z-30 font-mono text-base font-bold ${won ? "moved-up text-success" : "moved-down text-danger"}`}
    >
      {won ? "+" : "−"}
      {Math.abs(move.points)}
    </span>
  );
}

/** The points of the levels in a row that scrolls, and would cut them: they are drawn over it, in `block`, where the number is. */
export function useMoves(block: RefObject<HTMLElement>): { points: ReactNode; moved: (points: number, from: HTMLElement) => void } {
  const [move, setMove] = useState<Move | null>(null);
  return {
    points: move && <MovedPoints key={move.id} move={move} onEnd={() => setMove(null)} />,
    moved: (points, from) => {
      const [a, b] = [from.getBoundingClientRect(), block.current!.getBoundingClientRect()];
      setMove((m) => ({ id: (m?.id ?? 0) + 1, points, left: a.left - b.left + a.width / 2, top: a.top - b.top }));
    },
  };
}
