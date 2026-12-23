// Draws the LaTeX of the docs. Downloaded, with KaTeX, its styles and its fonts, by the pages that hold
// equations only (`DocsPage`). KaTeX's licence goes with the app: public/katex-license.txt.

import katex from "katex";
import "katex/dist/katex.min.css";
import type { DrawEquation } from "./render";

// The tests refuse an equation that does not parse. Should one still get here, it shows in red, not as an error.
export const drawEquation: DrawEquation = (tex, displayMode) => katex.renderToString(tex, { displayMode, throwOnError: false });
