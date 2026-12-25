// The docs in French: drafts, to verify. `source.json` holds which English text each part was made from.

import type { DocTranslation } from "..";

const sources = import.meta.glob<string>("./*.md", { query: "?raw", import: "default", eager: true });
const pages: DocTranslation = Object.fromEntries(Object.entries(sources).map(([path, text]) => [path.slice(2, -3), text]));
export default pages;
