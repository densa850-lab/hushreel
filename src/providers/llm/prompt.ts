import { z } from "zod";
import type { Config } from "../../config/schema.js";
import type { Script } from "../../types.js";

export const scriptSchema = z.object({
  title: z.string().min(3).max(100),
  description: z.string().default(""),
  tags: z.array(z.string()).default([]),
  scenes: z
    .array(
      z.object({
        narration: z.string().min(3),
        visualPrompt: z.string().min(3),
        keywords: z.array(z.string()).default([]),
      }),
    )
    .min(2)
    .max(14),
});

export const SYSTEM_PROMPT =
  "You write original scripts for short vertical videos for a faceless channel. " +
  "Reply with a single JSON object and nothing else. Be accurate: only state facts you are confident are true, " +
  "and hedge estimates. Do not imitate or quote any copyrighted work. Never describe real people's faces or likenesses, " +
  "logos, or copyrighted characters in visual prompts. Visual prompts must not ask for text inside the image.";

export function scriptPrompt(topic: string, config: Config): string {
  const words = Math.round(config.video.targetSeconds * 2.5);
  return `Write a script for a ${config.video.targetSeconds}-second vertical video.
Channel niche: ${config.niche}
Topic: ${topic}
Language of narration: ${config.language}
Narration length: about ${words} words in total, split into 5 to 8 scenes. Open with a hook in scene 1. End with a short call to action.
Return JSON with exactly this shape:
{"title": string (max 90 chars), "description": string, "tags": string[], "scenes": [{"narration": string, "visualPrompt": string (English, describes one image, no text in image), "keywords": string[] (2-3 English stock-photo search words)}]}`;
}

export function topicsPrompt(count: number, config: Config, history: string[]): string {
  const recent = history.slice(-40).map((h) => `- ${h}`).join("\n") || "(none)";
  return `Suggest ${count} fresh, specific video topics for a faceless short-video channel.
Niche: ${config.niche}. Language: ${config.language}.
Do not repeat or closely resemble these earlier topics:
${recent}
Return JSON: {"topics": string[]}`;
}

/** Pull the first JSON object out of a model reply (handles ```json fences and chatter). */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1]! : text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("model reply contained no JSON object");
  return JSON.parse(body.slice(start, end + 1));
}

export function parseScript(text: string): Script {
  return scriptSchema.parse(extractJson(text));
}
