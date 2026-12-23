// Intl.DisplayNames as Chrome has it: no name for about three languages in four of our list
// (those of language-more-names.ts), where Node knows them all.
import { MORE_NAMES } from "../src/lib/language-more-names";

export function namesAsInChrome(): () => void {
  const { DisplayNames } = Intl;
  class Chrome extends DisplayNames {
    override of(tag: string) {
      return MORE_NAMES.has(tag) || MORE_NAMES.has(tag.split("-")[0]!) ? undefined : super.of(tag);
    }
  }
  Object.defineProperty(Intl, "DisplayNames", { configurable: true, value: Chrome });
  return () => Object.defineProperty(Intl, "DisplayNames", { configurable: true, value: DisplayNames });
}
