# noBogus

Test LLM output the way unit tests test code.

You give it a prompt and some tests. It generates several outputs (LLM output
is nondeterministic, so one sample proves little) and checks each one:

- **Deterministic checks** (`src/checks.ts`): plain functions like "no
  em-dashes" or "under 300 characters". Must pass for every sample.
- **Judged tests** (`src/judge.ts`): a second model grades each output
  against a plain-English criterion and returns `{ pass, reason }` as JSON.

Each test passes if enough samples pass: `4/5 passed (80%), needed 70%`.

## Run it

Needs Node 22.18+ (runs `.ts` files directly) and [Ollama](https://ollama.com).

```sh
npm install
ollama pull gemma3:4b
npm test        # deterministic checks only (fast)
npm run eval    # everything, including the judge
```

The process exits with code 1 if the suite fails (by default, if any test
fails), so it works in CI as-is.

## Files

| File                      | What it does                                            |
| ------------------------- | ------------------------------------------------------- |
| `src/provider.ts`         | `LLMProvider` interface + Ollama implementation         |
| `src/checks.ts`           | deterministic checks                                    |
| `src/judge.ts`            | LLM-as-judge with safe JSON parsing                     |
| `src/rules.ts`            | reusable rules: a prompt instruction + its test         |
| `src/slop.ts`             | AI-slop rules: banned phrases/patterns + a judged check |
| `src/run.ts`              | builds the prompt, samples, runs tests, prints results  |
| `evals/brand.ts`          | the brand's voice as rules, shared by its suites        |
| `evals/marketing-copy.ts` | example suite                                           |

## Rules: prompt and tests declared together

A suite is a `task` (what to write), `rules`, and optional extra `tests`.
Each rule is an instruction plus the test that checks it:

```ts
rules: [...brand, sentences(2), maxChars(300), noPreamble, noSlop()],
```

The prompt is built as the task followed by one bullet per rule, and every
rule's test runs automatically. You can't add a requirement to the prompt
without testing it. Use `tests` for checks with no prompt line, like "did it
actually address the audience?".

## Brand voice as design tokens

`evals/brand.ts` works like a design-token file in CSS. A design system
defines its brand color once (`--brand-green: #00704A`, the Starbucks green)
and every component uses the token instead of hard-coding a hex value. Brand
rules do the same for voice:

```ts
// evals/brand.ts: the brand's "tokens", defined once
export const brandTone: Rule = {
  instruction: "Tone: calm, warm, plain-spoken. A kind neighbor who happens to be a lawyer, not an ad.",
  test: { name: "on-brand tone", criterion: "The tone is calm, warm and plain-spoken, not salesy or pushy." },
};
export const brandAvoidWords = avoidWords(["fight", "battle", "aggressive", "deserve", "maximize"]);
export const brand: Rule[] = [brandTone, brandAvoidWords];
```

```ts
// any suite: use the tokens, don't restate them
rules: [...brand, sentences(2), maxChars(300)],
```

| CSS design tokens                          | Brand rules                                             |
| ------------------------------------------ | ------------------------------------------------------- |
| `--brand-green: #00704A`                   | `brandTone`: "calm, warm, plain-spoken…"                |
| defined once, used by every component      | defined once, spread into every suite (`...brand`)      |
| change the token, every page updates       | change the rule, every prompt *and* its test update     |
| a linter flags hard-coded colors           | the rule's test flags off-brand output                  |

The last row is where the comparison gets better than CSS. A CSS token only
says what the color is, but a brand rule also carries its own test. When
someone edits the voice, every suite's prompt changes, and every suite starts
checking the output against the new voice, with no separate test to remember.

Keep brand tokens separate from task rules. `sentences(2)` and `maxChars(300)`
belong to one piece of copy, while `brand` is the same for a homepage intro,
an email or an FAQ answer. A second brand is a second file, and the suites
for that brand import it instead.

## Cleaning: fix exact things in code

Small models are good at content and tone but unreliable at exact characters
(curly apostrophes, dashes), and piling punctuation rules into the prompt
makes the rest of the output worse. So a suite can list `clean` steps that run
in order on every output before testing:

```ts
clean: [
  cleanTypography, // straight quotes; dashes, ; and : -> comma; no double spaces
  replaceWords({ navigate: "handle", navigating: "handling" }),
],
```

- `cleanTypography` handles typography. Semicolons and colons only change
  when followed by a space, so `3:30` and URLs are untouched.
- `replaceWords` swaps whole words, case-insensitive, keeping a leading
  capital. List each word form you want swapped.
- A clean step is just `(text: string) => string`, so you can write your own.

Tests check the cleaned text, i.e. what you'd actually ship. Put
`onlyPunctuation().test` in `tests` as a safety net for anything cleaning
doesn't handle.

## JSON output

Set `jsonKey` to have the model reply as `{"<key>": "..."}`:

```ts
jsonKey: "content",
```

- The prompt gets a line asking for that shape, and generation sends Ollama a
  JSON schema, so the model can only produce that shape.
- A built-in "JSON shape" test checks the raw reply anyway.
- Every other test runs on the `content` value (after `clean`).
- The example at the end of the run also prints the raw reply.

Leave `jsonKey` out and the model replies in plain text, as before.

## Knobs

| Env var                | Default     | Meaning                                             |
| ---------------------- | ----------- | --------------------------------------------------- |
| `GEN_MODEL`            | `gemma3:4b` | model being tested                                  |
| `JUDGE_MODEL`          | `gemma3:4b` | model that grades                                   |
| `EVAL_SAMPLES`         | `5`         | outputs generated per suite                         |
| `EVAL_THRESHOLD`       | `0.7`       | default pass rate for judged tests                  |
| `EVAL_SUITE_THRESHOLD` | `1`         | share of tests that must pass for the suite to pass |
| `EVAL_JUDGE`           | unset       | `1` turns judging on (`npm run eval`)               |

A suite can set `samples` and its own suite-level `threshold`, and each test
can set its own `threshold`.

Example: `JUDGE_MODEL=gemma4:latest EVAL_SAMPLES=10 npm run eval`

## Cheap first, production before shipping

Iterate on prompts with small local models: free and fast. Before shipping,
run the same suite against the production model. Only `src/provider.ts` knows
about Ollama, so adding e.g. a `ClaudeProvider` doesn't change any eval.

## Known limits

- **The judge can be wrong.** Read the reasons on failures and spot-check passes.
- **Output is nondeterministic.** 5 samples is a rough estimate; 4/5 and 5/5
  can be the same prompt on two runs. Raise `EVAL_SAMPLES` when it matters.
- **Small local models are weaker judges.** They miss nuance and sometimes
  break the JSON format (which counts as a failure).
- **Cleaning hides the model's habits.** Tests check the cleaned text, so they
  won't tell you the model still writes "navigate" or curly quotes. Look at
  the raw reply, or drop `clean` when comparing models.
