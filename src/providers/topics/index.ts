import type { Ctx, ScriptProvider, TopicProvider } from "../../types.js";
import { isRepeat } from "../../state.js";
import { SPACE_BANK } from "../llm/bank.js";

function firstFresh(candidates: string[], history: string[]): string | undefined {
  return candidates.find((c) => !isRepeat(c, history));
}

/** Offline: cycles through the bundled space-facts bank, then falls back to numbered generic topics. */
export class BuiltinTopics implements TopicProvider {
  constructor(private ctx: Ctx) {}
  async next({ history }: { history: string[] }): Promise<string> {
    const t = firstFresh(SPACE_BANK.map((e) => e.topic), history);
    if (t) return t;
    const n = history.length + 1;
    return `${this.ctx.config.niche}: idea number ${n}`;
  }
}

/** Topics listed in the config file (options.topics). Errors when the list is exhausted. */
export class ListTopics implements TopicProvider {
  constructor(private topics: string[]) {}
  async next({ history }: { history: string[] }): Promise<string> {
    const t = firstFresh(this.topics, history);
    if (!t) throw new Error("topic list is exhausted: every topic in options.topics has been used. Add more topics.");
    return t;
  }
}

/** Ask the script provider (LLM) for fresh topics and pick the first non-repeat. */
export class LlmTopics implements TopicProvider {
  constructor(private ctx: Ctx, private count = 8) {}
  async next({ history, script }: { history: string[]; script?: ScriptProvider }): Promise<string> {
    if (!script?.suggestTopics) throw new Error('topic provider "llm" needs a script provider that can suggest topics');
    for (let i = 0; i < 3; i++) {
      const topics = await script.suggestTopics(this.count, history);
      const t = firstFresh(topics, history);
      if (t) return t;
      this.ctx.log.debug("all suggested topics were repeats, asking again");
    }
    throw new Error("could not get a non-repeating topic after 3 tries");
  }
}
