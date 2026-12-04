// The rest of the project only talks to this interface, so a ClaudeProvider
// could be added later without touching any eval.
export interface LLMProvider {
  model: string;
  complete(prompt: string, options?: { temperature?: number; json?: boolean | object }): Promise<string>;
}

const OLLAMA_URL = "http://localhost:11434";

export class OllamaProvider implements LLMProvider {
  model: string;

  constructor(model: string) {
    this.model = model;
  }

  async complete(prompt: string, options: { temperature?: number; json?: boolean | object } = {}): Promise<string> {
    let res: Response;
    try {
      res = await fetch(`${OLLAMA_URL}/api/chat`, {
        method: "POST",
        body: JSON.stringify({
          model: this.model,
          messages: [{ role: "user", content: prompt }],
          stream: false, // one JSON reply is simpler than reading a stream
          // json: true asks for any JSON; a JSON schema object constrains the
          // output to exactly that shape (Ollama "structured outputs").
          format: options.json === true ? "json" : options.json || undefined,
          options: { temperature: options.temperature },
        }),
      });
    } catch (err) {
      // Fail fast with a message that says how to fix it, plus the underlying
      // cause (connection refused vs. reset mid-request are different problems).
      const cause = (err as { cause?: { code?: string; message?: string } }).cause;
      const detail = cause?.code ?? cause?.message ?? String(err);
      throw new Error(`Can't reach Ollama at ${OLLAMA_URL} (${detail}). If it isn't running, start it with: ollama serve`);
    }
    if (res.status === 404) throw new Error(`Model "${this.model}" isn't pulled. Run: ollama pull ${this.model}`);
    if (!res.ok) throw new Error(`Ollama error ${res.status}: ${await res.text()}`);

    const data = (await res.json()) as { message: { content: string } };
    return data.message.content;
  }
}
