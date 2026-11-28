import { describe, expect, it } from "vitest";
import { inflateSync } from "node:zlib";
import { extractJson, parseScript } from "../src/providers/llm/prompt.js";
import { GeminiClient, LlmScriptProvider, OllamaClient, OpenAiClient } from "../src/providers/llm/clients.js";
import { TemplateScriptProvider } from "../src/providers/llm/template.js";
import { SPACE_BANK } from "../src/providers/llm/bank.js";
import { BuiltinTopics, ListTopics } from "../src/providers/topics/index.js";
import { encodePng } from "../src/providers/visuals/png.js";
import { renderCard } from "../src/providers/visuals/cards.js";
import { makeCtx } from "./helpers.js";

const goodScript = { title: "A title", description: "d", tags: ["a"], scenes: [{ narration: "Hello there.", visualPrompt: "a star", keywords: ["star"] }, { narration: "Bye now.", visualPrompt: "moon", keywords: [] }] };

describe("script parsing", () => {
  it("extracts JSON from fenced and chatty replies", () => {
    expect(extractJson('Sure!\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('here {"a":2} done')).toEqual({ a: 2 });
    expect(() => extractJson("no json")).toThrow();
  });
  it("validates script shape", () => {
    expect(parseScript(JSON.stringify(goodScript)).scenes).toHaveLength(2);
    expect(() => parseScript(JSON.stringify({ title: "x", scenes: [] }))).toThrow();
  });
});

describe("LLM providers (mocked HTTP, no real network)", () => {
  const reply = (body: unknown) => async () => new Response(JSON.stringify(body), { status: 200 });

  it("openai: sends bearer key from env and parses the script", async () => {
    let seen: { url: string; headers: Record<string, string>; body: any } | undefined;
    const f: typeof fetch = async (url, init) => {
      seen = { url: String(url), headers: init!.headers as Record<string, string>, body: JSON.parse(String(init!.body)) };
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(goodScript) } }] }), { status: 200 });
    };
    const ctx = makeCtx({}, { OPENAI_API_KEY: "test-key-not-real" }, f);
    const s = await new LlmScriptProvider(new OpenAiClient({}, ctx), ctx).generateScript("topic");
    expect(s.title).toBe("A title");
    expect(seen!.url).toBe("https://api.openai.com/v1/chat/completions");
    expect(seen!.headers.authorization).toBe("Bearer test-key-not-real");
    expect(seen!.body.response_format).toEqual({ type: "json_object" });
  });

  it("openai: clear error when the key is missing", async () => {
    const ctx = makeCtx();
    await expect(new OpenAiClient({}, ctx).complete("s", "p")).rejects.toThrow(/OPENAI_API_KEY is not set/);
  });

  it("gemini and ollama parse their reply shapes", async () => {
    const g = makeCtx({}, { GEMINI_API_KEY: "k" }, reply({ candidates: [{ content: { parts: [{ text: JSON.stringify(goodScript) }] } }] }));
    expect((await new LlmScriptProvider(new GeminiClient({}, g), g).generateScript("t")).scenes).toHaveLength(2);
    const o = makeCtx({}, {}, reply({ message: { content: JSON.stringify(goodScript) } }));
    expect((await new LlmScriptProvider(new OllamaClient({}, o), o).generateScript("t")).title).toBe("A title");
  });

  it("retries once on invalid JSON, then fails clearly", async () => {
    let calls = 0;
    const f: typeof fetch = async () => {
      calls++;
      return new Response(JSON.stringify({ message: { content: "not json" } }), { status: 200 });
    };
    const ctx = makeCtx({}, {}, f);
    await expect(new LlmScriptProvider(new OllamaClient({}, ctx), ctx).generateScript("t")).rejects.toThrow(/valid script after 2 tries/);
    expect(calls).toBe(2);
  });
});

describe("offline providers", () => {
  it("template provider returns bundled scripts that are well formed", async () => {
    const p = new TemplateScriptProvider(makeCtx());
    for (const e of SPACE_BANK) {
      const s = await p.generateScript(e.topic);
      expect(() => parseScript(JSON.stringify(s))).not.toThrow();
      const words = s.scenes.map((x) => x.narration).join(" ").split(/\s+/).length;
      expect(words).toBeGreaterThan(60);
      expect(words).toBeLessThan(130);
    }
    expect((await p.generateScript("something else entirely")).scenes.length).toBeGreaterThan(1);
  });

  it("topic providers skip used topics", async () => {
    const ctx = makeCtx();
    const first = await new BuiltinTopics(ctx).next({ history: [] });
    const second = await new BuiltinTopics(ctx).next({ history: [first] });
    expect(second).not.toBe(first);
    const list = new ListTopics(["a topic", "another topic"]);
    expect(await list.next({ history: ["a topic"] })).toBe("another topic");
    await expect(list.next({ history: ["a topic", "another topic"] })).rejects.toThrow(/exhausted/);
  });

  it("cards provider makes a deterministic, valid PNG", () => {
    const a = renderCard(64, 96, 42, 200);
    const b = renderCard(64, 96, 42, 200);
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
    const png = encodePng(a, 64, 96);
    expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect(png.readUInt32BE(16)).toBe(64);
    expect(png.readUInt32BE(20)).toBe(96);
    const idatLen = png.readUInt32BE(33);
    const raw = inflateSync(png.subarray(41, 41 + idatLen));
    expect(raw.length).toBe((64 * 3 + 1) * 96);
  });
});
