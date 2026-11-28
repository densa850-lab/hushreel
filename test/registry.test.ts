import { describe, expect, it } from "vitest";
import { Registry } from "../src/registry.js";
import { createRegistries } from "../src/providers/index.js";
import { makeCtx } from "./helpers.js";

describe("registry", () => {
  it("registers, lists and creates providers", () => {
    const r = new Registry<{ hi(): string }>("demo").register("a", "first", (o) => ({ hi: () => `hi ${String(o.name)}` }));
    expect(r.has("a")).toBe(true);
    expect(r.list().map((x) => x.id)).toEqual(["a"]);
    expect(r.create("a", { name: "x" }, makeCtx()).hi()).toBe("hi x");
  });

  it("rejects duplicates and lists known ids for unknown providers", () => {
    const r = new Registry<number>("demo").register("a", "", () => 1);
    expect(() => r.register("a", "", () => 2)).toThrow(/already registered/);
    expect(() => r.create("zzz", {}, makeCtx())).toThrow(/Unknown demo provider "zzz". Available: a/);
  });

  it("ships every advertised built-in provider", () => {
    const regs = createRegistries();
    const ids = (r: { list(): { id: string }[] }) => r.list().map((x) => x.id);
    expect(ids(regs.script)).toEqual(["template", "openai", "gemini", "ollama"]);
    expect(ids(regs.tts)).toEqual(expect.arrayContaining(["edge-tts", "elevenlabs", "piper", "espeak-ng", "silent"]));
    expect(ids(regs.visuals)).toEqual(expect.arrayContaining(["a1111", "comfyui", "pexels", "image-url", "cards"]));
    expect(ids(regs.publisher)).toEqual(["dry-run", "youtube", "instagram", "tiktok"]);
    expect(ids(regs.topic)).toEqual(["builtin", "list", "llm"]);
  });

  it("lets users plug in their own provider", async () => {
    const regs = createRegistries();
    regs.topic.register("fixed", "always the same", () => ({ next: async () => "my topic" }));
    expect(await regs.topic.create("fixed", {}, makeCtx()).next({ history: [] })).toBe("my topic");
  });
});
