import type { LLMProvider } from "./provider.ts";

export type Verdict = { pass: boolean; reason: string };

// Ask another model to grade the output. "reason" comes before "pass" so the
// model explains itself first and then commits to a verdict.
export async function judge(provider: LLMProvider, output: string, criterion: string): Promise<Verdict> {
  const prompt = `Decide whether the TEXT meets the CRITERION.

CRITERION: ${criterion}

TEXT:
"""
${output}
"""

Respond with JSON only, exactly this shape:
{"reason": "<one short sentence>", "pass": true or false}`;

  // Temperature 0 so the same output gets the same grade as often as possible.
  const raw = await provider.complete(prompt, { temperature: 0, json: true });

  // The model can return anything, so check the shape before trusting it.
  // Anything malformed counts as a failure, with the raw text as the reason.
  try {
    const v = JSON.parse(raw);
    if (typeof v?.pass === "boolean" && typeof v?.reason === "string") {
      return { pass: v.pass, reason: v.reason };
    }
  } catch {
    // not JSON; fall through
  }
  return { pass: false, reason: `malformed judge output: ${raw}` };
}
