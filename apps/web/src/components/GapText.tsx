import type { CSSProperties } from "react";
import { gapPlaces, joinsLetters, ZWJ } from "../lib/gap-text";

/** `count` equal dashes under a text, each short of its share on both sides, so two never touch. */
function dashes(count: number): CSSProperties {
  return {
    backgroundImage: "linear-gradient(90deg, transparent 0.07em, rgb(var(--color-content)) 0.07em calc(100% - 0.07em), transparent calc(100% - 0.07em))",
    backgroundSize: `${100 / count}% 2px`,
    backgroundPosition: "0 100%",
    backgroundRepeat: count === 1 ? "no-repeat" : "repeat-x",
  };
}

/** For the letters drawn one by one and for the field over them: the same widths, or the caret drifts. */
export const evenLetters = (typed: string): CSSProperties | undefined =>
  joinsLetters(typed) ? undefined : { fontKerning: "none", fontVariantLigatures: "none" };

/**
 * What a gap shows, under its transparent field: the letters typed, in the sentence's own font, each
 * over its dash, then one dash per place left. An input alone cannot draw this: its letters would
 * need a fixed width, and would not join those around it. Letters that join (Arabic) stay one text,
 * over as many equal dashes.
 */
export function GapText({ typed, slots, wide, joinBefore, joinAfter }: {
  typed: string;
  slots: number;
  wide: boolean;
  /** The letter before the gap, and the one after it, join what the gap holds. */
  joinBefore: boolean;
  joinAfter: boolean;
}) {
  const { letters, left } = gapPlaces(typed, slots);
  return (
    <span aria-hidden data-gap className="pointer-events-none select-none" style={evenLetters(typed)}>
      {joinsLetters(typed) ? (
        <span data-letters={letters.length} style={dashes(letters.length)}>
          {joinBefore && ZWJ}
          {letters.join("")}
          {joinAfter && left === 0 && ZWJ}
        </span>
      ) : (
        letters.map((letter, i) => (
          <span key={i} data-letters={1} style={dashes(1)}>
            {letter}
          </span>
        ))
      )}
      {Array.from({ length: left }, (_, i) => (
        // The inner span has the height of the letters' own, so every dash is on one line.
        <span key={`left-${i}`} data-place className="inline-block">
          <span style={{ ...dashes(1), paddingInline: wide ? "0.38em" : "0.14em" }}>{"\u00A0"}</span>
        </span>
      ))}
    </span>
  );
}
