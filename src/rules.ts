import * as check from "./checks.ts";
import type { Test } from "./run.ts";

// A rule pairs an instruction for the prompt with the test that checks it.
// Declaring them together means you can't add a requirement to the prompt
// and forget to test it (or test something the prompt never asked for).
export type Rule = { instruction: string; test: Test };

// --- Standard library ----------------------------------------------------------
// Instructions are phrased as what to do, not only what to avoid: small models
// follow "use a comma instead" better than "no em-dashes".

export const noEmDashes: Rule = {
  instruction: "Do not use em-dashes (—). Use a comma or a period instead.",
  test: { name: "no em-dashes", check: check.noEmDashes },
};

export const noEnDashes: Rule = {
  instruction: "Do not use en-dashes (–). Use a comma or a period instead.",
  test: { name: "no en-dashes", check: check.noEnDashes },
};

export const noDashes: Rule = {
  instruction: "Do not use em-dashes (—) or en-dashes (–). Use a comma or a period instead.",
  test: { name: "no em- or en-dashes", check: check.noDashes },
};

export const noSemicolons: Rule = {
  instruction: "Do not use semicolons (;). Use a period instead.",
  test: { name: "no semicolons", check: check.noSemicolons },
};

// Allowlist instead of blocklist. Banning one mark just pushes the model to
// the next-closest one (ban dashes and you get semicolons), so name what IS
// allowed and every substitute is caught at once.
const codePoint = (c: string) => `"${c}" (U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")})`;

export const onlyPunctuation = (allowed = `.,?!'"-`): Rule => ({
  instruction: `Use only these punctuation marks: ${[...allowed].join(" ")}  Nothing else: no dashes, semicolons, colons, or parentheses.`,
  test: {
    name: `only punctuation ${allowed}`,
    check: (t) => {
      const bad = check.disallowedPunctuation(t, allowed);
      // Show code points: ’ vs ' and – vs - look identical in many terminals.
      return { pass: bad.length === 0, reason: `found ${bad.map(codePoint).join(", ")}` };
    },
  },
});

export const noDoubleSpaces: Rule = {
  instruction:
    "Do not use any double spaces, ie '  '. use a single space instead.",
  test: { name: "no double spaces", check: check.noDoubleSpaces },
};

export const straightQuotes: Rule = {
  instruction: `Use straight quotes and apostrophes (' and "), never curly ones.`,
  test: { name: "no fancy quotes", check: check.noFancyQuotes },
};

export const noPreamble: Rule = {
  instruction:
    "Reply with only the text itself: no intro line, and don't wrap it in quotation marks.",
  test: { name: "no preamble", check: check.noPreamble },
};

export const noCodeFences: Rule = {
  instruction: "Do not use Markdown code fences (```).",
  test: { name: "no code fences", check: check.noCodeFences },
};

export const validJSON: Rule = {
  instruction: "Reply with valid JSON only, no other text.",
  test: { name: "valid JSON", check: check.isValidJSON },
};

// Parameterized rules are plain functions that return a Rule.

export const maxChars = (n: number): Rule => ({
  instruction: `Keep it under ${n} characters.`,
  test: {
    name: `under ${n} characters`,
    check: (t) => check.maxChars(t, n - 1),
  },
});

export const maxWords = (n: number): Rule => ({
  instruction: `Use at most ${n} words.`,
  test: { name: `at most ${n} words`, check: (t) => check.maxWords(t, n) },
});

export const sentences = (n: number): Rule => ({
  instruction: `Write exactly ${n} sentence${n === 1 ? "" : "s"}.`,
  test: {
    name: `exactly ${n} sentence${n === 1 ? "" : "s"}`,
    check: (t) => check.sentenceCount(t, n),
  },
});

export const avoidWords = (words: string[]): Rule => ({
  instruction: `Do not use these words: ${words.join(", ")}.`,
  test: {
    name: `avoids: ${words.join(", ")}`,
    check: (t) => check.excludesAll(t, words),
  },
});
