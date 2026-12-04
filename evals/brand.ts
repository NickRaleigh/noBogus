import { avoidWords, type Rule } from "../src/rules.ts";

// The brand's voice, written once and reused by every suite for this brand.
// Tone has no deterministic check, so its test is a judge criterion.

export const brandTone: Rule = {
  instruction: "Tone: calm, warm, plain-spoken. A kind neighbor who happens to be a lawyer, not an ad.",
  test: {
    name: "on-brand tone (calm, warm, not salesy)",
    criterion: "The tone is calm, warm and plain-spoken, not salesy or pushy.",
    threshold: 0.7,
  },
};

// Combat and sales words that make personal injury copy sound like an ad.
export const brandAvoidWords = avoidWords(["fight", "battle", "aggressive", "deserve", "maximize"]);

/** Spread into a suite's rules: `rules: [...brand, ...]` */
export const brand: Rule[] = [brandTone, brandAvoidWords];
