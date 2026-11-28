import type { Ctx, Script, ScriptProvider } from "../../types.js";
import { fetchWithTimeout, requireEnv } from "../../util.js";
import { SYSTEM_PROMPT, extractJson, parseScript, scriptPrompt, topicsPrompt } from "./prompt.js";

export interface LlmClient {
  complete(system: string, prompt: string): Promise<string>;
}

/** Wraps any chat-completion client into a ScriptProvider (prompting, JSON parsing, one retry). */
export class LlmScriptProvider implements ScriptProvider {
  constructor(private client: LlmClient, private ctx: Ctx) {}

  async generateScript(topic: string): Promise<Script> {
    const prompt = scriptPrompt(topic, this.ctx.config);
    let lastErr: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      const reply = await this.client.complete(SYSTEM_PROMPT, attempt === 0 ? prompt : `${prompt}\nYour previous reply was not valid JSON for this schema (${String(lastErr)}). Reply with valid JSON only.`);
      try {
        return parseScript(reply);
      } catch (e) {
        lastErr = e;
        this.ctx.log.debug(`script parse failed: ${String(e)}`);
      }
    }
    throw new Error(`The model did not return a valid script after 2 tries: ${String(lastErr)}`);
  }

  async suggestTopics(count: number, history: string[]): Promise<string[]> {
    const reply = await this.client.complete(SYSTEM_PROMPT, topicsPrompt(count, this.ctx.config, history));
    const j = extractJson(reply) as { topics?: unknown };
    if (!Array.isArray(j.topics)) throw new Error("model reply had no topics array");
    return j.topics.filter((t): t is string => typeof t === "string" && t.trim().length > 2);
  }
}

async function jsonOrThrow(res: Response, who: string): Promise<any> {
  const text = await res.text();
  if (!res.ok) throw new Error(`${who} HTTP ${res.status}: ${text.slice(0, 300)}`);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${who} returned non-JSON: ${text.slice(0, 200)}`);
  }
}

export class OpenAiClient implements LlmClient {
  constructor(private o: Record<string, unknown>, private ctx: Ctx) {}
  async complete(system: string, prompt: string): Promise<string> {
    const key = requireEnv(this.ctx.env, String(this.o.apiKeyEnv ?? "OPENAI_API_KEY"), "OpenAI-compatible API key");
    const base = String(this.o.baseUrl ?? "https://api.openai.com/v1").replace(/\/$/, "");
    const res = await fetchWithTimeout(this.ctx.fetch, `${base}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: String(this.o.model ?? "gpt-4o-mini"),
        messages: [
          { role: "system", content: system },
          { role: "user", content: prompt },
        ],
        response_format: { type: "json_object" },
        temperature: Number(this.o.temperature ?? 0.8),
      }),
    });
    const j = await jsonOrThrow(res, "OpenAI");
    return String(j.choices?.[0]?.message?.content ?? "");
  }
}

export class GeminiClient implements LlmClient {
  constructor(private o: Record<string, unknown>, private ctx: Ctx) {}
  async complete(system: string, prompt: string): Promise<string> {
    const key = requireEnv(this.ctx.env, String(this.o.apiKeyEnv ?? "GEMINI_API_KEY"), "Google AI Studio API key");
    const model = String(this.o.model ?? "gemini-2.5-flash");
    const res = await fetchWithTimeout(this.ctx.fetch, `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature: Number(this.o.temperature ?? 0.8) },
      }),
    });
    const j = await jsonOrThrow(res, "Gemini");
    return String(j.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "");
  }
}

export class OllamaClient implements LlmClient {
  constructor(private o: Record<string, unknown>, private ctx: Ctx) {}
  async complete(system: string, prompt: string): Promise<string> {
    const host = String(this.o.host ?? this.ctx.env.OLLAMA_HOST ?? "http://127.0.0.1:11434").replace(/\/$/, "");
    const res = await fetchWithTimeout(
      this.ctx.fetch,
      `${host}/api/chat`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: String(this.o.model ?? "llama3.1"),
          stream: false,
          format: "json",
          messages: [
            { role: "system", content: system },
            { role: "user", content: prompt },
          ],
        }),
      },
      600_000,
    );
    const j = await jsonOrThrow(res, "Ollama");
    return String(j.message?.content ?? "");
  }
}
