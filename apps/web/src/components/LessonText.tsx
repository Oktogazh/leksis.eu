import { useLayoutEffect, useMemo, useRef, type MouseEvent } from "react";
import { createCourseRenderer, type CourseRenderer, type RenderedText } from "@leksis/course";
import { useLearner } from "../lib/learner";
import { navigateTo } from "../lib/routes";

let renderer: CourseRenderer | null = null;

/** A text of a course as safe HTML (ADR-0023 §6), its lesson links pointing at this plugin's lessons. */
export function useCourseText(markdown: string, plugin: string): RenderedText {
  const { lessonPath } = useLearner().paths;
  return useMemo(() => {
    renderer ??= createCourseRenderer(window);
    return renderer(markdown, { lessonHref: (lesson, second) => lessonPath(plugin, lesson, second) });
  }, [markdown, plugin, lessonPath]);
}

/** The seconds a text points at, in order, each once. */
export const timecodesOf = (text: RenderedText): number[] =>
  [...new Set(text.links.flatMap((l) => (l.kind === "time" ? [l.second] : [])))].sort((a, b) => a - b);

const TIMECODE = "a[data-second]:not([data-lesson])";

/**
 * The text of a lesson. `html` comes from `useCourseText`, never from anywhere else.
 * `onSecond` plays the recording from a timecode; null shows the timecodes as plain text.
 */
export function LessonText({
  html,
  language,
  current,
  onSecond,
  onLesson,
}: {
  html: string;
  language: string;
  /** The timecode of the phrase being heard. */
  current: number | null;
  onSecond: ((second: number) => void) | null;
  /** Follows a link to another lesson; by default, its page. */
  onLesson?: (lesson: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const playable = onSecond !== null;

  // Without a recording a timecode leads nowhere: without `href` it also leaves the tab order.
  useLayoutEffect(() => {
    for (const a of box.current!.querySelectorAll(TIMECODE)) {
      if (playable) a.setAttribute("href", `#${a.getAttribute("data-second")}`);
      else a.removeAttribute("href");
    }
  }, [html, playable]);

  useLayoutEffect(() => {
    for (const a of box.current!.querySelectorAll(TIMECODE)) {
      if (playable && current !== null && Number(a.getAttribute("data-second")) === current) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
    }
  }, [html, playable, current]);

  const onClick = (e: MouseEvent<HTMLElement>) => {
    // A modified click opens the address elsewhere: it carries the second too.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    const a = (e.target as HTMLElement).closest("a[href]");
    if (!a) return;
    if (a.hasAttribute("data-lesson")) {
      e.preventDefault();
      if (onLesson) onLesson(a.getAttribute("data-lesson")!);
      else navigateTo(a.getAttribute("href")!);
    } else if (a.hasAttribute("data-second")) {
      e.preventDefault();
      onSecond?.(Number(a.getAttribute("data-second")));
    }
  };

  const content = useMemo(() => ({ __html: html }), [html]);
  return (
    <div
      ref={box}
      lang={language}
      dir="auto"
      data-player={playable ? "on" : "off"}
      className="docs-prose lesson-text"
      onClick={onClick}
      dangerouslySetInnerHTML={content}
    />
  );
}
