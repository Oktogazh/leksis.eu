// Play, Translate, Learn: in Daylight, the shape under the page one is on glides to the page one opens. The edge in front
// leaves first and the other follows, so it stretches on the way, while its round corners pass from one diagonal to the
// other and back. Not for people who ask their device for less movement.

const TIME = 460;
const FRONT = "cubic-bezier(0.2, 0.8, 0.25, 1)";
const BACK = "cubic-bezier(0.65, 0, 0.2, 1)";

/** From where `before` stands to where `now` does: the two places of the switch, whose shape is their `::before`. */
export function glide(before: Element, now: Element): void {
  if (document.documentElement.dataset.look !== "daylight" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const [a, b] = [before.getBoundingClientRect(), now.getBoundingClientRect()];
  const move = (frames: Keyframe[], first: boolean) => now.animate(frames, { duration: TIME, easing: first ? FRONT : BACK, pseudoElement: "::before" });
  move([{ left: `${a.left - b.left}px` }, { left: "0px" }], a.left > b.left);
  move([{ right: `${b.right - a.right}px` }, { right: "0px" }], a.left < b.left);
  now.animate([{ borderRadius: "14px 4px" }, { borderRadius: "4px 14px", offset: 0.45 }, { borderRadius: "14px 4px" }], { duration: TIME * 1.25, easing: "ease-in-out", pseudoElement: "::before" });
}
