/** The score of a version (ADR-0027): its sign and one decimal, `+41.1`, `−2.3`, `0.0`. */
export const formatScore = (score: number, language: string): string =>
  new Intl.NumberFormat(language, { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: "exceptZero" }).format(score).replace("-", "−");
