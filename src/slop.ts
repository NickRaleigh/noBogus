import type { Verdict } from "./judge.ts";
import type { Rule } from "./rules.ts";

// "AI slop": phrases and tics that make text read as machine-written.
// Phrases are lowercase with straight apostrophes; matching handles the rest.

const PHRASES: Record<string, string[]> = {
  "fake candor": [
    "to be honest", "honestly", "i'll be straight with you", "worth being honest",
    "let's be real", "here's the thing", "the truth is",
  ],
  "validation filler": [
    "great question", "you're absolutely right", "that tension is real",
    "really important point", "i hear you", "makes total sense",
  ],
  "grandiose framing": [
    "in today's fast-paced world", "ever-evolving landscape", "game-changer", "game changer",
    "paradigm shift", "unlock", "unleash", "harness the power", "elevate", "empower", "supercharge",
  ],
  "overused vocabulary": [
    "delve", "dive deep", "deep dive", "tapestry", "navigate", "leverage", "robust", "seamless",
    "holistic", "nuanced", "multifaceted", "testament to", "crucial", "pivotal", "vital",
    "foster", "cultivate", "realm", "journey",
  ],
  "hedging and wrap-ups": [
    "it's important to note", "worth noting", "that said", "with that in mind", "ultimately",
    "at the end of the day", "in conclusion", "in summary", "i hope this helps",
    "let me know if you have any other questions", "feel free to reach out",
  ],
  "pseudo-depth": [
    "speaks to a broader truth", "here's where it gets interesting", "the real question is",
    "and that's the point", "sit with that",
  ],
};

// Structural tics a regex can catch. [^.!?]* keeps a match inside one sentence.
const PATTERNS: Record<string, RegExp> = {
  "not only... but also": /\bnot only\b[^.!?]*\bbut also\b/i,
  "whether you're X or Y": /\bwhether you(?:'re| are)\b[^.!?]*\bor\b/i,
  "it's not just X, it's Y": /\b(?:it's|it is) not (?:just|only)\b[^.!?]*\b(?:it's|it is)\b/i,
  "this isn't about X. it's about Y": /\b(?:isn't|is not) (?:just )?about\b[^.!?]*[.!?]\s*it's about\b/i,
  "bolded label on a bullet": /^\s*[-*]\s+\*\*[^*\n]+:\*\*/m,
};

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Whole-word match that also accepts common word forms of the last word, so
// "navigate" catches "navigating" and "navigated", but "vital" doesn't fire
// inside "vitality".
function phraseRegex(phrase: string): RegExp {
  const stem = escape(phrase).replace(/e$/, "e?");
  return new RegExp(`\\b${stem}(?:s|es|d|ed|ing)?\\b`, "i");
}

/** Every slop phrase or pattern found in the text, labeled with its category. */
export function findSlop(text: string, allow: string[] = []): string[] {
  // Models write "It’s" with a curly apostrophe; straighten before matching.
  const normalized = text.replace(/[‘’]/g, "'");
  const hits: string[] = [];
  for (const [category, phrases] of Object.entries(PHRASES)) {
    for (const phrase of phrases) {
      if (!allow.includes(phrase) && phraseRegex(phrase).test(normalized)) hits.push(`"${phrase}" (${category})`);
    }
  }
  for (const [name, pattern] of Object.entries(PATTERNS)) {
    if (pattern.test(normalized)) hits.push(`${name} (structure)`);
  }
  return hits;
}

/**
 * Deterministic: no slop phrases or structural patterns.
 * The prompt gets one short line, not the whole list: a long banned list
 * swamps a short task and can prime a small model to use those very words.
 * `allow` lets a brand keep words that are legitimate for it (e.g. "foster").
 */
export const noSlop = (allow: string[] = []): Rule => ({
  instruction: "Write plainly and directly: no filler, hedging, buzzwords, or wrap-up lines.",
  test: {
    name: "no AI slop phrases",
    check: (t): Verdict => {
      const hits = findSlop(t, allow);
      return { pass: hits.length === 0, reason: `found ${hits.join(", ")}` };
    },
  },
});

/** Judged: the tics a regex can't reliably catch. */
export const noSlopStructure: Rule = {
  instruction: "Avoid rhetorical tricks: no lists of three for rhythm, no closing summary or moral.",
  test: {
    name: "no AI slop structure",
    criterion:
      "The text avoids AI-writing tics: no rhetorical triplets (three parallel words or " +
      "phrases used for rhythm), no closing one-line summary or moral, no pseudo-profound " +
      "lines like 'this speaks to a broader truth', and no grandiose framing.",
  },
};
