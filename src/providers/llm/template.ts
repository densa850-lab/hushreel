import type { Ctx, Script, ScriptProvider } from "../../types.js";
import { SPACE_BANK, findEntry, genericScript } from "./bank.js";

/** Offline provider: no key, no network. Only has real content for the bundled "space facts" demo bank. */
export class TemplateScriptProvider implements ScriptProvider {
  constructor(private ctx: Ctx) {}

  async generateScript(topic: string): Promise<Script> {
    const e = findEntry(topic);
    if (e) return { title: e.title, description: e.description, tags: e.tags, scenes: e.scenes };
    this.ctx.log.warn(`template provider has no bundled script for "${topic}"; using a generic placeholder. Use openai, gemini or ollama for real scripts.`);
    return genericScript(topic, this.ctx.config.niche);
  }

  async suggestTopics(count: number): Promise<string[]> {
    return SPACE_BANK.slice(0, count).map((e) => e.topic);
  }
}
