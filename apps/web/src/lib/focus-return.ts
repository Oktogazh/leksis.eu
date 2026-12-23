// Where the focus goes back to when a window closes. Safari does not give it to a button that is clicked,
// so there the element that had it is no help: the last one clicked is used instead.

let clicked: HTMLElement | null = null;
if (typeof document !== "undefined") {
  document.addEventListener("click", (e) => (clicked = (e.target as Element).closest<HTMLElement>("button, a[href], summary")), true);
}

/** What opened the window being opened. */
export function opener(): HTMLElement | null {
  const focused = document.activeElement as HTMLElement | null;
  return focused && focused !== document.body ? focused : clicked;
}
