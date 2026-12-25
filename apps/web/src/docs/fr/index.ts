// The docs in French: drafts, to verify. `source.json` holds which English text each part was made from.

import type { DocTranslation } from "..";
import philosophy from "./philosophy.md?raw";
import courses from "./courses.md?raw";
import rating from "./rating.md?raw";
import corpusFormat from "./corpus-format.md?raw";
import exerciseSettings from "./exercise-settings.md?raw";
import plugins from "./plugins.md?raw";
import buildingACourse from "./building-a-course.md?raw";
import relevance from "./relevance.md?raw";
import privacy from "./privacy.md?raw";

const pages: DocTranslation = {
  philosophy,
  courses,
  rating,
  "corpus-format": corpusFormat,
  "exercise-settings": exerciseSettings,
  plugins,
  "building-a-course": buildingACourse,
  privacy,
  relevance,
};
export default pages;
