import { styleText } from "node:util";
import { hasJsonShape, jsonField } from "./checks.ts";
import { judge, type Verdict } from "./judge.ts";
import { OllamaProvider } from "./provider.ts";
import type { Rule } from "./rules.ts";

// Colors via Node's built-in styleText (no dependency). It drops the colors
// automatically when output isn't a terminal or NO_COLOR is set.
const green = (s: string) => styleText("green", s);
const red = (s: string) => styleText("red", s);
const yellow = (s: string) => styleText("yellow", s);
const dim = (s: string) => styleText("dim", s);
const bold = (s: string) => styleText("bold", s);

// Knobs, all from env vars.
const GEN_MODEL = process.env.GEN_MODEL || "gemma3:4b";
const JUDGE_MODEL = process.env.JUDGE_MODEL || "gemma3:4b";
const SAMPLES = Number(process.env.EVAL_SAMPLES || 5);
const THRESHOLD = Number(process.env.EVAL_THRESHOLD || 0.7);
// Fraction of tests that must pass for the whole suite to pass. Default 1.0:
// any failing test fails the suite, like a normal test runner.
const SUITE_THRESHOLD = Number(process.env.EVAL_SUITE_THRESHOLD || 1);
const JUDGING = process.env.EVAL_JUDGE === "1";

// A test is either a deterministic check (default threshold 1.0)
// or a plain-English criterion for the judge (default THRESHOLD).
// Simple checks return true/false; richer ones return { pass, reason } so a
// failure can say what went wrong (e.g. which banned phrase matched).
// Checks get the tested text and, if they need it, the model's raw reply
// (e.g. to check JSON shape when the tested text is one field inside it).
export type Test =
  | { name: string; check: (output: string, raw: string) => boolean | Verdict; threshold?: number }
  | { name: string; criterion: string; threshold?: number };

export type Suite = {
  name: string;
  task: string; // what to write; rules add the constraints
  rules?: Rule[]; // each adds a prompt line and a test
  tests?: Test[]; // extra tests with no prompt line
  jsonKey?: string; // reply as {"<key>": "..."}; tests run on that value
  clean?: ((output: string) => string)[]; // applied in order to each output before testing
  samples?: number;
  threshold?: number; // fraction of tests that must pass for the suite to pass
};

// The prompt is the task plus one bullet per rule, so every instruction the
// model sees has a matching test, and the tests are the rules' tests plus extras.
function buildPrompt(suite: Suite): string {
  const rules = suite.rules ?? [];
  const lines = rules.map((r) => `- ${r.instruction}`);
  if (suite.jsonKey) lines.push(`- Reply with only a JSON object in this shape: {"${suite.jsonKey}": "<your text>"}`);
  if (lines.length === 0) return suite.task;
  return `${suite.task}\n\nRules:\n${lines.join("\n")}`;
}

const asVerdict = (r: boolean | Verdict): Verdict => (typeof r === "boolean" ? { pass: r, reason: "" } : r);

const pct = (x: number) => `${Math.round(x * 100)}%`;
const secs = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

// Run an async call and push its duration (ms) onto `times`.
async function timed<T>(times: number[], fn: () => Promise<T>): Promise<T> {
  const start = performance.now();
  try {
    return await fn();
  } finally {
    times.push(performance.now() - start);
  }
}

function timingLine(label: string, times: number[]): string {
  if (times.length === 0) return `${label}  no calls`;
  const total = times.reduce((a, b) => a + b, 0);
  return `${label}  ${times.length} calls, total ${secs(total)}, avg ${secs(total / times.length)}, slowest ${secs(Math.max(...times))}`;
}

export async function runSuite(suite: Suite): Promise<void> {
  const gen = new OllamaProvider(GEN_MODEL);
  const judgeModel = new OllamaProvider(JUDGE_MODEL);
  const genTimes: number[] = [];
  const judgeTimes: number[] = [];
  const suiteStart = performance.now();
  const n = suite.samples ?? SAMPLES;
  const prompt = buildPrompt(suite);
  const key = suite.jsonKey;
  // With jsonKey: enforce the shape at generation time with a JSON schema
  // (so it's nearly always right), and still test it, on the raw reply.
  const schema = key ? { type: "object", properties: { [key]: { type: "string" } }, required: [key], additionalProperties: false } : undefined;
  const shapeTest: Test[] = key
    ? [{ name: `JSON shape {"${key}": string}`, check: (_out, raw) => hasJsonShape(raw, key) }]
    : [];
  const tests = [...shapeTest, ...(suite.rules ?? []).map((r) => r.test), ...(suite.tests ?? [])];

  // Output is nondeterministic, so generate several samples once and reuse
  // them for every test. Adding a test never adds generation calls.
  // Calls run one at a time so each recorded duration is honest.
  console.log(`\n${bold(suite.name)}`);
  // Show the assembled prompt, since it's built from parts.
  console.log(dim(prompt.replace(/^/gm, "  │ ")) + "\n");
  console.log(dim(`  generating ${n} samples with ${GEN_MODEL}...`) + "\n");
  // raws: exactly what the model replied. outputs: what the tests check
  // (the JSON field if jsonKey is set, then run through each clean step in order).
  const raws: string[] = [];
  const outputs: string[] = [];
  for (let i = 0; i < n; i++) {
    const raw = await timed(genTimes, () => gen.complete(prompt, { json: schema }));
    const text = key ? jsonField(raw, key) : raw;
    raws.push(raw);
    outputs.push((suite.clean ?? []).reduce((t, step) => step(t), text));
  }

  let passedTests = 0;
  let failedTests = 0;
  let skippedTests = 0;
  // Which tests each sample failed, so we can show a clean example at the end.
  const failedBy: string[][] = outputs.map(() => []);
  for (const test of tests) {
    if ("criterion" in test && !JUDGING) {
      console.log(dim(`  - ${test.name} (skipped, judging is off)`));
      skippedTests++;
      continue;
    }

    const failures: string[] = [];
    for (const [i, output] of outputs.entries()) {
      const { pass, reason } =
        "check" in test
          ? asVerdict(test.check(output, raws[i]!))
          : await timed(judgeTimes, () => judge(judgeModel, output, test.criterion));
      if (!pass) failedBy[i]!.push(test.name);
      if (!pass) failures.push(`      ${reason ? yellow(reason) + "\n      " : ""}${dim(JSON.stringify(output))}`);
    }

    const threshold = test.threshold ?? ("check" in test ? 1 : THRESHOLD);
    const passed = n - failures.length;
    const ok = passed / n >= threshold;
    if (ok) passedTests++;
    else failedTests++;
    const color = ok ? green : red;
    const rate = `${passed}/${n} passed (${pct(passed / n)}), needed ${pct(threshold)}`;
    console.log(`  ${color(ok ? "✓" : "✗")} ${test.name}: ${color(rate)}`);
    for (const f of failures) console.log(f);
  }

  // Show what the model actually produces: a sample that passed every test
  // that ran, or if none did, the one that failed the fewest.
  const best = failedBy.reduce((b, f, i) => (f.length < failedBy[b]!.length ? i : b), 0);
  const misses = failedBy[best]!;
  console.log(
    "\n  " +
      (misses.length === 0
        ? bold(green(`sample that passed every test (#${best + 1}):`))
        : bold(yellow(`no sample passed everything; closest (#${best + 1}) failed: ${misses.join(", ")}`))),
  );
  console.log(`  ${outputs[best]}`);
  if (key) console.log(dim(`  raw reply: ${raws[best]}`));

  // One-line verdict, like a test runner's footer.
  const summary = [
    green(`${passedTests} passed`),
    failedTests ? red(`${failedTests} failed`) : `${failedTests} failed`,
    skippedTests ? dim(`${skippedTests} skipped`) : "",
  ].filter(Boolean);
  // Suite pass rate counts only tests that ran: skipped tests aren't failures.
  const ran = passedTests + failedTests;
  const suiteRate = ran ? passedTests / ran : 1;
  const suiteThreshold = suite.threshold ?? SUITE_THRESHOLD;
  const suitePassed = suiteRate >= suiteThreshold;
  const rateText = `${passedTests}/${ran} passed (${pct(suiteRate)}), needed ${pct(suiteThreshold)}`;
  console.log(`\n  ${bold("tests")}       ${summary.join(", ")}  ${dim(`· ${rateText}`)}`);

  console.log(dim(`  ${timingLine("generation", genTimes)}`));
  console.log(dim(`  ${timingLine("judge     ", judgeTimes)}`));
  console.log(dim(`  wall clock  ${secs(performance.now() - suiteStart)}   models: gen=${GEN_MODEL} judge=${JUDGE_MODEL}`));

  // The final verdict goes last, where your eye lands.
  console.log(`\n  ${bold("suite")}       ${suitePassed ? bold(green("PASS")) : bold(red("FAIL"))}  ${rateText}\n`);

  // A non-zero exit code makes this usable in CI without a test framework.
  if (!suitePassed) process.exitCode = 1;
}
