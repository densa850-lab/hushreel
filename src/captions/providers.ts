import { exec } from "../util.js";
import { estimateWordTimings } from "./timing.js";
import type { CaptionProvider, WordTiming } from "../types.js";
import { readFileSync, existsSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, basename } from "node:path";

export class EstimateCaptions implements CaptionProvider {
  async align({ text, durationSec }: { text: string; durationSec: number }): Promise<WordTiming[]> {
    return estimateWordTimings(text, durationSec);
  }
}

/**
 * Optional: use OpenAI's open-source `whisper` CLI (pip install openai-whisper) for real word timestamps.
 * Falls back to estimation if whisper is missing or fails. Best effort in v0.1.
 */
export class WhisperCaptions implements CaptionProvider {
  constructor(private model = "base", private language?: string) {}
  async align({ text, audioPath, durationSec }: { text: string; audioPath?: string; durationSec: number }): Promise<WordTiming[]> {
    if (!audioPath) return estimateWordTimings(text, durationSec);
    try {
      const out = mkdtempSync(join(tmpdir(), "hushreel-whisper-"));
      const args = [audioPath, "--model", this.model, "--output_format", "json", "--word_timestamps", "True", "--output_dir", out];
      if (this.language) args.push("--language", this.language);
      const r = await exec("whisper", args, { timeoutMs: 600_000 });
      const file = join(out, basename(audioPath).replace(/\.[^.]+$/, "") + ".json");
      if (r.code !== 0 || !existsSync(file)) throw new Error(r.stderr.slice(-300));
      const j = JSON.parse(readFileSync(file, "utf8")) as { segments: { words?: { word: string; start: number; end: number }[] }[] };
      const words = j.segments.flatMap((s) => s.words ?? []).map((w) => ({ word: w.word.trim(), start: w.start, end: w.end }));
      return words.length ? words : estimateWordTimings(text, durationSec);
    } catch {
      return estimateWordTimings(text, durationSec);
    }
  }
}
