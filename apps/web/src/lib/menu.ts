import type { Section } from "./routes";

/** The look of every row of the menu. */
export const MENU_ROW = "relative flex min-h-[2.75rem] w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left focus:outline-none focus-visible:ring-2";

export type MenuEntry = "play" | "translate" | "learn" | "progress" | "leaderboards" | "activity" | "store" | "teach" | "docs" | "dictionary" | "settings";

/** The main screens, in order, in the side menu and in the switch at the top. `learn`: a course is added, or one teaches a language they practise. */
export const mainEntries = (learn: boolean): ("play" | "translate" | "learn")[] => ["play", "translate", ...(learn ? (["learn"] as const) : [])];

/** The entry of the menu one is in. A lesson belongs to Learn once its course is added, to Plugins before. */
export function currentEntry(section: Section, added: readonly string[], learn = added.length > 0): MenuEntry {
  switch (section.kind) {
    case "learn":
      // Without lessons nor a course to add, Learn is not in the menu.
      return learn ? "learn" : "store";
    case "lesson":
      return added.includes(section.plugin) ? "learn" : "store";
    case "add":
    case "bring":
    case "start":
    case "edit":
    case "preview":
    case "versions":
    case "learners":
      return "teach";
    case "plugin":
    case "corpus":
      return "store";
    default:
      return section.kind;
  }
}
