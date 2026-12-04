// Deterministic checks: plain functions, no LLM, same answer every time.
// Each takes the model's output and returns true if it passes.

// Case-insensitive, because models vary capitalization freely.
const has = (text: string, phrase: string) =>
  text.toLowerCase().includes(phrase.toLowerCase());

// --- Content -----------------------------------------------------------------

export const notEmpty = (text: string) => text.trim().length > 0;

export const includesAll = (text: string, phrases: string[]) =>
  phrases.every((p) => has(text, p));

export const excludesAll = (text: string, phrases: string[]) =>
  !phrases.some((p) => has(text, p));

export const matches = (text: string, pattern: RegExp) => pattern.test(text);

// --- Length ------------------------------------------------------------------

export const maxChars = (text: string, n: number) => text.length <= n;

export const maxWords = (text: string, n: number) =>
  text.trim().split(/\s+/).filter(Boolean).length <= n;

// Rough heuristic: counts runs of . ! ? followed by whitespace or the end,
// allowing closing quotes or brackets in between (so `done.”` counts).
// Abbreviations like "Dr." or "U.S." will throw it off.
export const sentenceCount = (text: string, n: number) =>
  (text.trim().match(/[.!?]+["'”’)\]]*(?=\s|$)/g) ?? []).length === n;

// --- Typography --------------------------------------------------------------

export const noEmDashes = (text: string) => !text.includes("—");

// En-dash (–) is shorter than an em-dash (—) and easy to miss in a terminal.
export const noEnDashes = (text: string) => !text.includes("–");

// Both of the above. A plain hyphen (-) is still allowed.
export const noDashes = (text: string) => noEmDashes(text) && noEnDashes(text);

export const noSemicolons = (text: string) => !text.includes(";");

// Every punctuation mark in the text that isn't in `allowed`, without repeats.
// "Punctuation" here means anything that isn't a letter, digit or whitespace.
export const disallowedPunctuation = (text: string, allowed: string) =>
  [...new Set(text.match(/[^\p{L}\p{N}\s]/gu) ?? [])].filter((c) => !allowed.includes(c));

export const noDoubleSpaces =(text: string) => !text.includes("  ");

// Curly quotes and apostrophes: ‘ ’ “ ”. Models love these; many CMSs and
// codebases don't.
export const noFancyQuotes = (text: string) => !/[‘’“”]/.test(text);

// --- Format ------------------------------------------------------------------

// Models often wrap answers in ```json ... ``` even when told not to.
export const noCodeFences = (text: string) => !text.includes("```");

export function isValidJSON(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

// For prose prompts: catches a model that answered with a JSON object instead.
export const isNotJSON = (text: string) => !isValidJSON(text);

// Chatty openers like "Sure! Here's your intro:" instead of just the answer.
export const noPreamble = (text: string) =>
  !/^\s*(sure|certainly|of course|absolutely|here('s| is| are))\b/i.test(text);

// --- Structured output ---------------------------------------------------------

function parseObject(raw: string): Record<string, unknown> | undefined {
  try {
    const v: unknown = JSON.parse(raw);
    return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

/** Is `raw` exactly a JSON object with one string field named `key`? */
export function hasJsonShape(raw: string, key: string): { pass: boolean; reason: string } {
  const obj = parseObject(raw);
  if (!obj) return { pass: false, reason: "not a JSON object" };
  if (typeof obj[key] !== "string") return { pass: false, reason: `missing string field "${key}"` };
  const extra = Object.keys(obj).filter((k) => k !== key);
  return { pass: extra.length === 0, reason: `unexpected keys: ${extra.join(", ")}` };
}

/** The string at `key`, or "" if the output isn't the right shape. */
export const jsonField = (raw: string, key: string): string => {
  const value = parseObject(raw)?.[key];
  return typeof value === "string" ? value : "";
};
