import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { formatTimecode, playedSeconds, type LessonMedia, type PlayedRange } from "@leksis/types";

export interface LessonPlayerHandle {
  /** Go to a second; with `play`, start playing from it. */
  goTo(second: number, play: boolean): void;
  /** The second being played, exactly. */
  now(): number;
  /** Play or pause. */
  toggle(): void;
  pause(): void;
  playing(): boolean;
}

const ARROW_STEP = 5;

/**
 * The player of a lesson's recording. Its strip shows what has really been heard, so that what is
 * left to hear is visible: "in full" is about the seconds played, not about reaching the end.
 */
export const LessonPlayer = forwardRef<
  LessonPlayerHandle,
  {
    media: LessonMedia;
    /** Where to start, in seconds. */
    start: number;
    /** What was heard so far, this sitting included; null when nobody counts (the editor). */
    heard: readonly PlayedRange[] | null;
    listened: boolean;
    /** Seconds the text points at, drawn as ticks. */
    marks: readonly number[];
    /** At each step of the playback: the second, and the stretches played since the file was loaded. */
    onProgress: (second: number, played: PlayedRange[]) => void;
    /** Playback stopped: a good moment to save. */
    onStop: () => void;
    onReachable: (reachable: boolean) => void;
    /** The file says how long it is: the length stated in the course may be wrong. */
    onLength?: (seconds: number) => void;
  }
>(function LessonPlayer({ media, start, heard, listened, marks, onProgress, onStop, onReachable, onLength }, ref) {
  const { t } = useTranslation();
  const el = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  /** A second to go to once the file is ready. */
  const pending = useRef<number | null>(start || null);
  /** One silent new try per interruption: a file host's temporary address may have expired. */
  const retried = useRef(false);
  const [second, setSecond] = useState(start);
  const [duration, setDuration] = useState(media.duration);
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [failed, setFailed] = useState(false);
  const [dragged, setDragged] = useState<number | null>(null);

  const play = () => {
    // Refused without a gesture, or interrupted by a pause: the button simply stays on "Play".
    el.current?.play().catch(() => undefined);
  };

  const goTo = (to: number, andPlay = false) => {
    const media = el.current;
    if (!media) return;
    const s = Math.min(Math.max(to, 0), duration);
    setSecond(s);
    if (media.readyState >= 1) media.currentTime = s;
    else pending.current = s;
    if (andPlay) play();
  };
  const now = () => (pending.current === null && el.current?.readyState ? el.current.currentTime : second);
  const toggle = () => (playing ? el.current?.pause() : play());
  useImperativeHandle(ref, () => ({ goTo, now, toggle, pause: () => el.current?.pause(), playing: () => playing }));

  const reload = (andPlay: boolean) => {
    pending.current = second;
    setFailed(false);
    onReachable(true);
    el.current?.load();
    if (andPlay) play();
  };

  const onError = () => {
    // `playing` is still the state before the failure.
    if (!retried.current && second > 0 && el.current?.played.length) {
      retried.current = true;
      reload(playing);
      return;
    }
    setPlaying(false);
    setWaiting(false);
    setFailed(true);
    onReachable(false);
    onStop();
  };

  const onTime = () => {
    const media = el.current!;
    if (pending.current !== null || media.readyState < 1) return;
    const played: PlayedRange[] = [];
    for (let i = 0; i < media.played.length; i++) played.push([media.played.start(i), media.played.end(i)]);
    if (!media.paused) retried.current = false;
    setSecond(media.currentTime);
    onProgress(media.currentTime, played);
  };

  // React's onChange follows the drag; the native event says where it ended.
  const commit = useRef<() => void>(() => undefined);
  commit.current = () => {
    goTo(Number(slider.current!.value));
    setDragged(null);
  };
  useEffect(() => {
    const input = slider.current;
    if (!input) return;
    const end = () => commit.current();
    input.addEventListener("change", end);
    return () => input.removeEventListener("change", end);
  }, [failed]);

  const onKeyDown = (e: KeyboardEvent) => {
    const step = { ArrowRight: ARROW_STEP, ArrowUp: ARROW_STEP, ArrowLeft: -ARROW_STEP, ArrowDown: -ARROW_STEP }[e.key];
    if (step === undefined) return;
    e.preventDefault();
    goTo((el.current?.readyState ? el.current.currentTime : second) + step);
  };

  const video = media.type.startsWith("video/");
  // A phone keeps playing an <audio> with its screen locked, not a <video>.
  const Media = video ? "video" : "audio";
  const shown = dragged ?? second;
  const pct = (s: number) => `${(Math.min(s, duration) / duration) * 100}%`;
  // Rounded down, and never 100 before it is: the last percent matters to whoever is after it.
  const percent = Math.min(99, Math.floor((playedSeconds(heard ?? []) / Math.min(duration, media.duration)) * 100));

  return (
    <section aria-label={t("lesson.player")} className={`${failed ? "" : "sticky top-0 z-10"} -mx-4 bg-canvas sm:-mx-2 sm:px-2 sm:pt-2`}>
      <div className="border-b px-4 py-3 sm:rounded-2xl sm:border sm:bg-surface">
      {/* The file is only ever a direct link checked by the course validator. */}
      <Media
        ref={el}
        src={media.url}
        preload="metadata"
        {...(video ? { playsInline: true } : {})}
        className={video && !failed ? "mb-3 max-h-[40vh] w-full rounded-lg bg-black" : "hidden"}
        onLoadedMetadata={() => {
          const media = el.current!;
          if (Number.isFinite(media.duration) && media.duration > 0) {
            setDuration(media.duration);
            onLength?.(media.duration);
          }
          if (pending.current !== null) media.currentTime = pending.current;
          pending.current = null;
          setFailed(false);
          onReachable(true);
        }}
        onTimeUpdate={onTime}
        onPlay={() => setPlaying(true)}
        onPlaying={() => setWaiting(false)}
        onWaiting={() => setWaiting(true)}
        onPause={() => {
          setPlaying(false);
          setWaiting(false);
          onTime();
          onStop();
        }}
        onError={onError}
      />
      {failed ? (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 text-sm text-content">
          <p>{t("lesson.unreachable")}</p>
          <button type="button" onClick={() => reload(false)} className="rounded-lg border px-3 py-1.5 hover:border-primary">
            {t("lesson.retry")}
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={toggle}
            aria-label={playing ? t("lesson.pause") : t("lesson.play")}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-fg hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <svg viewBox="0 0 24 24" className="h-6 w-6 fill-current" aria-hidden>
              <path d={playing ? "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" : "M8 5v14l11-7z"} />
            </svg>
          </button>
          <div className="min-w-0 flex-1">
            <div className="relative h-6">
              <div className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 overflow-hidden rounded-full bg-content/15" aria-hidden>
                {(listened ? ([[0, duration]] as const) : (heard ?? [])).map(([from, to]) => (
                  <span key={from} className="absolute inset-y-0 bg-primary" style={{ left: pct(from), width: pct(to - from) }} />
                ))}
              </div>
              {marks.map((m) => (
                <span key={m} className="absolute bottom-0 h-1 w-px bg-content-subtle" style={{ left: pct(m) }} aria-hidden />
              ))}
              <input
                ref={slider}
                type="range"
                min={0}
                max={duration}
                step={0.1}
                value={shown}
                onChange={(e) => setDragged(Number(e.target.value))}
                onKeyDown={onKeyDown}
                aria-label={t("lesson.seek")}
                aria-valuetext={t("lesson.seekValue", { time: formatTimecode(shown), duration: formatTimecode(duration) })}
                className="lesson-seek"
              />
            </div>
            <div className="mt-0.5 flex justify-between gap-3 text-xs text-content-muted">
              <span className="font-mono tabular-nums">
                {formatTimecode(shown)} / {formatTimecode(duration)}
              </span>
              <span aria-live="off">{waiting ? t("lesson.loadingAudio") : heard === null ? "" : listened ? t("lesson.heardAll") : t("lesson.heard", { percent })}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => goTo((el.current?.currentTime || second) - 10)}
            aria-label={t("lesson.back10")}
            title={t("lesson.back10")}
            className="shrink-0 rounded-lg border px-2.5 py-2 font-mono text-xs text-content hover:border-primary"
          >
            −10 s
          </button>
        </div>
      )}
      </div>
    </section>
  );
});
