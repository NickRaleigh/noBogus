import { cleanTypography, replaceWords } from "../src/clean.ts";
import { maxChars, noPreamble, onlyPunctuation, sentences } from "../src/rules.ts";
import { runSuite } from "../src/run.ts";
import { noSlop, noSlopStructure } from "../src/slop.ts";
import { brand } from "./brand.ts";

await runSuite({
  name: "marketing copy: personal injury intro",

  // What to write and for whom. Formatting and tone come from the rules below.
  task: `Write an intro for a personal injury law firm's web page.

The reader was just in a car accident. They may be hurt, shaken, and unsure
what to do next. Open by acknowledging what they're going through, then say
plainly that help is available and the next step is easy.`,

  // Each rule adds one line to the prompt AND one test. Kept to content and
  // tone: what the model is good at. Typography is handled by `clean` below.
  rules: [...brand, sentences(2), maxChars(300), noPreamble, noSlop(), noSlopStructure],

  // Reply as {"content": "..."}. Shape is enforced and tested; every other
  // test runs on the "content" value.
  jsonKey: "content",

  // Steps run in order on each output before testing: fix exact characters
  // (quotes, dashes, double spaces), then swap known buzzwords for plain words.
  clean: [
    cleanTypography,
    replaceWords({ navigate: "handle", navigating: "handling", navigated: "handled" }),
  ],

  // Tests with no matching prompt line.
  tests: [
    // Safety net on the cleaned text: catches anything clean() doesn't handle (e.g. parentheses).
    onlyPunctuation().test,
    {
      name: "speaks to someone recently in a car accident",
      criterion: "The audience is someone recently in a car accident.",
      threshold: 0.8,
    },
  ],

  // samples: 10, // override EVAL_SAMPLES for this suite

  // The suite passes if at least 80% of its tests pass (overrides EVAL_SUITE_THRESHOLD).
  threshold: 0.8,
});
