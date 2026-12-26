import type { Section } from "./routes";

/** The look of every row of the menu. */
export const MENU_ROW = "relative flex min-h-[2.75rem] w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left focus:outline-none focus-visible:ring-2";

export type MenuEntry = "play" | "translate" | "learn" | "progress" | "leaderboards" | "store" | "teach" | "docs" | "dictionary";

/** The main screens, in order, in the side menu and in the switch at the top. Learn is for people who have a plugin with lessons. */
export const mainEntries = (hasLessons: boolean): ("play" | "translate" | "learn")[] => ["play", "translate", ...(hasLessons ? (["learn"] as const) : [])];

/** The entry of the menu one is in. A lesson belongs to Learn once its course is added, to Plugins before. */
export function currentEntry(section: Section, added: readonly string[]): MenuEntry {
  switch (section.kind) {
    case "learn":
      // Without lessons, Learn is not in the menu.
      return added.length ? "learn" : "store";
    case "lesson":
      return added.includes(section.plugin) ? "learn" : "store";
    case "add":
    case "start":
    case "edit":
    case "preview":
    case "versions":
    case "learners":
      return "teach";
    case "plugin":
    case "corpus":
      return "store";
    // In the footer, not in the menu.
    case "activity":
      return "leaderboards";
    default:
      return section.kind;
  }
}
