// Post-processing for things that must be exact. Small models are good at
// content and tone but unreliable at exact characters (curly apostrophes,
// dashes), and asking harder in the prompt makes the rest of the output worse.
// So the model handles judgment, code handles typography, and the tests run
// on the cleaned text, which is what would actually ship.

export function cleanTypography(text: string): string {
  return text
    .replace(/[‘’]/g, "'") // curly apostrophes/single quotes -> straight
    .replace(/[“”]/g, '"') // curly double quotes -> straight
    .replace(/\s*[—–]\s*|\s+-\s+/g, ", ") // em/en-dashes and spaced hyphens -> comma
    // Semicolons and colons that join clauses -> comma. Only when followed by a
    // space, so times (3:30) and URLs (https://) are left alone. Not a period:
    // that would add a sentence and break sentence-count rules.
    .replace(/\s*[;:]\s+/g, ", ")
    .replace(/ {2,}/g, " ") // collapse double spaces
    .trim();
}

// Returns a clean step that swaps whole words, e.g. { navigate: "handle" }.
// Case-insensitive, and keeps a leading capital ("Navigate" -> "Handle").
// Exact words only: list other forms yourself ({ navigating: "handling" }),
// since there's no reliable way to inflect the replacement automatically.
export function replaceWords(swaps: Record<string, string>): (text: string) => string {
  return (text) => {
    let result = text;
    for (const [from, to] of Object.entries(swaps)) {
      const word = new RegExp(`\\b${from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi");
      result = result.replace(word, (match) =>
        match[0] === match[0]!.toUpperCase() ? to[0]!.toUpperCase() + to.slice(1) : to,
      );
    }
    return result;
  };
}
