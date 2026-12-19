// Construit le front statique dans dist/ : copie src/ et public/, empaquette le module glicko partagé (packages/glicko)
// en dist/glicko.js, et convertit docs/elo/ALGORITHME.md en dist/algorithme.html (écran « Comment ça marche »).
import { build } from "esbuild";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ici = dirname(fileURLToPath(import.meta.url));
const dist = join(ici, "dist");
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
cpSync(join(ici, "src"), dist, { recursive: true });
cpSync(join(ici, "public"), dist, { recursive: true });
await build({ entryPoints: [join(ici, "../../packages/glicko/src/index.ts")], bundle: true, format: "esm", outfile: join(dist, "glicko.js"), target: "es2020", minify: false, logLevel: "warning" });

/** Markdown minimal (titres, paragraphes, listes, tableaux, code, citations, gras, italique, code en ligne, liens). */
export function markdown(md) {
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const enLigne = (s) => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>").replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  const L = md.split("\n"); const out = []; let i = 0;
  while (i < L.length) {
    const l = L[i];
    if (/^```/.test(l)) { const b = []; i++; while (i < L.length && !/^```/.test(L[i])) b.push(esc(L[i++])); i++; out.push(`<pre><code>${b.join("\n")}</code></pre>`); continue; }
    const h = /^(#{1,4})\s+(.*)$/.exec(l); if (h) { const n = Math.min(4, h[1].length + 1); out.push(`<h${n}>${enLigne(h[2])}</h${n}>`); i++; continue; }
    if (/^\|/.test(l)) { const rows = []; while (i < L.length && /^\|/.test(L[i])) rows.push(L[i++]); const cells = (r) => r.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const [tete, , ...corps] = rows; out.push(`<table><thead><tr>${cells(tete).map((c) => `<th>${enLigne(c)}</th>`).join("")}</tr></thead><tbody>${corps.map((r) => `<tr>${cells(r).map((c) => `<td>${enLigne(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`); continue; }
    if (/^\s*([-*]|\d+\.)\s+/.test(l)) { const ord = /^\s*\d+\./.test(l); const it = []; while (i < L.length && /^\s*([-*]|\d+\.)\s+/.test(L[i])) { let t = L[i++].replace(/^\s*([-*]|\d+\.)\s+/, ""); while (i < L.length && /^\s{2,}\S/.test(L[i]) && !/^\s*([-*]|\d+\.)\s+/.test(L[i])) t += " " + L[i++].trim(); it.push(`<li>${enLigne(t)}</li>`); } out.push(ord ? `<ol>${it.join("")}</ol>` : `<ul>${it.join("")}</ul>`); continue; }
    if (/^>\s?/.test(l)) { const b = []; while (i < L.length && /^>\s?/.test(L[i])) b.push(L[i++].replace(/^>\s?/, "")); out.push(`<blockquote>${enLigne(b.join(" "))}</blockquote>`); continue; }
    if (!l.trim() || /^---+$/.test(l)) { i++; continue; }
    const p = []; while (i < L.length && L[i].trim() && !/^(#|\||```|>|\s*([-*]|\d+\.)\s)/.test(L[i])) p.push(L[i++]); out.push(`<p>${enLigne(p.join(" "))}</p>`);
  }
  return out.join("\n");
}
writeFileSync(join(dist, "algorithme.html"), markdown(readFileSync(join(ici, "../../docs/elo/ALGORITHME.md"), "utf-8")));
console.log("front construit dans", dist);
