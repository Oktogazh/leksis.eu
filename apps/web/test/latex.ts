// Computes with the LaTeX of the docs, so that a test can hold the published equations against the code.
// Only what the docs use: fractions, roots, powers, `cases`, `aligned`, min, max, ln, clamp, |x|, ⌈x⌉ and the
// functions a page defines. Anything else is an error.

type Node =
  | { is: "number"; value: number }
  | { is: "symbol"; name: string }
  | { is: "call"; name: string; args: Node[] }
  | { is: "op"; op: "+" | "-" | "*" | "/" | "^"; a: Node; b: Node }
  | { is: "cases"; rows: { value: Node; when: [Node, Node] | null }[] };

interface Statement {
  left: Node;
  relation: string;
  right: Node;
}

const RELATIONS = ["=", "\\le", "\\ge", "\\propto"];
const SPACES = /^\\(?:left|right|[ ,;])$/;
const FUNCTIONS: Record<string, (...x: number[]) => number> = {
  min: Math.min,
  max: Math.max,
  ln: Math.log,
  sqrt: Math.sqrt,
  abs: Math.abs,
  ceil: Math.ceil,
  clamp: (x, a, b) => Math.min(b, Math.max(a, x)),
};

/** The equations of a piece of LaTeX. */
export function statements(tex: string): Statement[] {
  const tokens = [...tex.matchAll(/\\\\(?:\[[^\]]*\])?|\\[a-zA-Z]+(?:\{(?:aligned|cases)\})?|\\.|\d+(?:\.\d+)?|\S/g)].map((m) => m[0]).filter((t) => !SPACES.test(t));
  let at = 0;
  const peek = () => tokens[at];
  const fail = (): never => {
    throw new Error(`cannot read ${tokens.slice(at, at + 6).join(" ")} in ${tex}`);
  };
  const eat = (t: string) => (peek() === t ? tokens[at++]! : fail());
  const op = (o: "+" | "-" | "*" | "/" | "^", a: Node, b: Node): Node => ({ is: "op", op: o, a, b });
  const number = (value: number): Node => ({ is: "number", value });
  /** The letters of a group, or one token. */
  const words = (): string => {
    if (peek() === "\\text" || peek() === "\\mathrm") at++;
    if (peek() !== "{") return tokens[at++]!;
    let out = "";
    for (at++; peek() !== "}"; at++) out += peek() ?? fail();
    at++;
    return out;
  };
  const group = (): Node => {
    if (peek() !== "{") return /^\d/.test(peek() ?? "") ? number(Number(tokens[at++])) : symbol();
    at++;
    const x = sum();
    eat("}");
    return x;
  };
  const list = (close: string): Node[] => {
    const args = [sum()];
    while (peek() === ",") at++, args.push(sum());
    eat(close);
    return args;
  };
  function symbol(): Node {
    const first = peek() ?? fail();
    if (!/^(?:[a-zA-Z]|\\(?:mathrm|text|mu|varphi|sigma|pi|tau|Delta))$/.test(first)) fail();
    let name = first.startsWith("\\") && first !== "\\mathrm" && first !== "\\text" ? tokens[at++]!.slice(1) : words();
    if (peek() === "_") at++, (name += `_${words()}`);
    while (peek() === "'") at++, (name += "'");
    if (peek() === "^" && tokens[at + 1] === "*") (at += 2), (name += "*");
    if ((name === "g" || name === "f") && peek() === "(") return at++, { is: "call", name, args: list(")") };
    return { is: "symbol", name };
  }
  const called = (name: string): Node => (eat("("), { is: "call", name, args: list(")") });
  function primary(): Node {
    const t = peek() ?? fail();
    if (/^\d/.test(t)) return at++, number(Number(t));
    if (t === "{") return group();
    if (t === "(") {
      at++;
      const x = sum();
      eat(")");
      return x;
    }
    if (t === "\\frac" || t === "\\dfrac") {
      at++;
      const a = group();
      return op("/", a, group());
    }
    if (t === "\\sqrt") return at++, { is: "call", name: "sqrt", args: [group()] };
    if (t === "\\lvert") return at++, { is: "call", name: "abs", args: list("\\rvert") };
    if (t === "\\lceil") return at++, { is: "call", name: "ceil", args: list("\\rceil") };
    if (t === "\\min" || t === "\\max" || t === "\\ln") return at++, called(t.slice(1));
    if (t === "\\operatorname") return at++, called(words());
    if (t === "\\begin{cases}") return cases();
    return symbol();
  }
  function cases(): Node {
    const rows: { value: Node; when: [Node, Node] | null }[] = [];
    eat("\\begin{cases}");
    while (peek() !== "\\end{cases}") {
      const value = sum();
      eat("&");
      const said = words();
      if (said === "if") {
        const a = sum();
        eat("=");
        rows.push({ value, when: [a, sum()] });
      } else if (said === "otherwise") rows.push({ value, when: null });
      else fail();
      if (peek()?.startsWith("\\\\")) at++;
    }
    at++;
    return { is: "cases", rows };
  }
  function power(): Node {
    const x = primary();
    return peek() === "^" ? (at++, op("^", x, group())) : x;
  }
  const ENDS = new Set([undefined, "+", "-", ")", "}", ",", "&", "\\rvert", "\\rceil", "\\qquad", "\\end{cases}", "\\end{aligned}", ...RELATIONS]);
  function product(): Node {
    let x = power();
    for (;;) {
      const t = peek();
      if (t === "\\cdot" || t === "/") at++, (x = op(t === "/" ? "/" : "*", x, power()));
      else if (ENDS.has(t) || t!.startsWith("\\\\")) return x;
      else x = op("*", x, power());
    }
  }
  function sum(): Node {
    let x = peek() === "-" ? (at++, op("-", number(0), product())) : product();
    while (peek() === "+" || peek() === "-") {
      const o = tokens[at++] as "+" | "-";
      x = op(o, x, product());
    }
    return x;
  }

  const out: Statement[] = [];
  const between = (t: string | undefined) => t !== undefined && (t === "&" || t === "\\qquad" || t.startsWith("\\\\") || t === "\\begin{aligned}" || t === "\\end{aligned}");
  for (;;) {
    while (between(peek())) at++;
    if (peek() === undefined) return out;
    const left = sum();
    if (peek() === "&") at++;
    const relation = RELATIONS.includes(peek() ?? "") ? tokens[at++]! : fail();
    out.push({ left, relation, right: sum() });
  }
}

type Given = Record<string, number | ((page: Values) => number)>;
/** Asks for a value by its name on the page, without spaces: `RD_after`, `varphi_j`, `r'`. */
export interface Values {
  get(name: string): number;
  call(name: string, x: number): number;
}

/** The equations of a page, taken together. */
export class Equations {
  private readonly named = new Map<string, Node>();
  private readonly functions = new Map<string, { of: string; is: Node }>();
  /** Those that define nothing new: they must hold. */
  readonly others: Statement[] = [];

  constructor(tex: readonly string[]) {
    for (const s of tex.flatMap(statements)) {
      const { left, relation, right } = s;
      const of = left.is === "call" ? left.args[0] : undefined;
      if (relation === "=" && left.is === "symbol" && !this.named.has(left.name)) this.named.set(left.name, right);
      else if (relation === "=" && left.is === "call" && of?.is === "symbol" && !this.functions.has(left.name)) this.functions.set(left.name, { of: of.name, is: right });
      else this.others.push(s);
    }
  }

  /** Every value of the page that follows from these; a given value replaces its equation. */
  from(given: Given): Values & { side(node: Node): number } {
    const known = new Map<string, number>([["pi", Math.PI], ["e", Math.E]]);
    const value = (node: Node, local?: [string, number]): number => {
      const v = (n: Node) => value(n, local);
      switch (node.is) {
        case "number": return node.value;
        case "symbol": return local?.[0] === node.name ? local[1] : page.get(node.name);
        case "call": {
          const args = node.args.map(v);
          const f = Object.hasOwn(FUNCTIONS, node.name) ? FUNCTIONS[node.name] : undefined;
          return f ? f(...args) : page.call(node.name, args[0]!);
        }
        case "cases": {
          const row = node.rows.find(({ when }) => !when || v(when[0]) === v(when[1]));
          if (!row) throw new Error("no case applies");
          return v(row.value);
        }
        case "op": {
          const [a, b] = [v(node.a), v(node.b)];
          return node.op === "+" ? a + b : node.op === "-" ? a - b : node.op === "*" ? a * b : node.op === "/" ? a / b : a ** b;
        }
      }
    };
    const page = {
      get: (name: string): number => {
        let x = known.get(name);
        if (x === undefined) {
          const g = Object.hasOwn(given, name) ? given[name] : undefined;
          const node = this.named.get(name);
          if (g === undefined && !node) throw new Error(`the page does not say what ${name} is`);
          x = typeof g === "number" ? g : g ? g(page) : value(node!);
          known.set(name, x);
        }
        return x;
      },
      call: (name: string, x: number): number => {
        const f = this.functions.get(name);
        if (!f) throw new Error(`the page does not say what ${name} does`);
        return value(f.is, [f.of, x]);
      },
      side: (node: Node) => value(node),
    };
    return page;
  }
}
