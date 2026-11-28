import { mkdtempSync, writeFileSync, writeFileSync as write, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Ctx, TtsProvider, VoiceResult } from "../../types.js";
import { exec, fetchWithTimeout, hasBinary, probeDuration, requireEnv } from "../../util.js";

const EDGE_DEFAULT_VOICES: Record<string, string> = {
  en: "en-US-AriaNeural",
  hi: "hi-IN-SwaraNeural",
  es: "es-ES-ElviraNeural",
  fr: "fr-FR-DeniseNeural",
  de: "de-DE-KatjaNeural",
  pt: "pt-BR-FranciscaNeural",
  it: "it-IT-ElsaNeural",
  ja: "ja-JP-NanamiNeural",
};

async function finish(path: string): Promise<VoiceResult> {
  return { path, durationSec: await probeDuration(path) };
}

/**
 * edge-tts: free, no API key. Uses the `edge-tts` CLI (pip install edge-tts), which talks to
 * Microsoft's Edge read-aloud service. That service is unofficial, so check its terms for your use.
 */
export class EdgeTts implements TtsProvider {
  constructor(private o: Record<string, unknown>, private ctx: Ctx) {}
  async synthesize(text: string, outBase: string): Promise<VoiceResult> {
    const bin = String(this.o.bin ?? this.ctx.env.EDGE_TTS_BIN ?? "edge-tts");
    const lang = this.ctx.config.language.split("-")[0]!.toLowerCase();
    const voice = this.ctx.config.voice.name ?? EDGE_DEFAULT_VOICES[lang] ?? EDGE_DEFAULT_VOICES.en!;
    const out = `${outBase}.mp3`;
    const dir = mkdtempSync(join(tmpdir(), "hushreel-edge-"));
    const file = join(dir, "text.txt");
    writeFileSync(file, text);
    let r;
    try {
      r = await exec(bin, ["--file", file, "--voice", voice, `--rate=${this.ctx.config.voice.rate}`, "--write-media", out], { timeoutMs: 120_000 });
    } catch (e) {
      throw new Error(`edge-tts not available (${(e as Error).message}). Install with: pip install edge-tts`);
    }
    if (r.code !== 0 || !existsSync(out)) throw new Error(`edge-tts failed: ${r.stderr.trim().split("\n").slice(-2).join(" ")}`);
    return finish(out);
  }
}

export class ElevenLabsTts implements TtsProvider {
  constructor(private o: Record<string, unknown>, private ctx: Ctx) {}
  async synthesize(text: string, outBase: string): Promise<VoiceResult> {
    const key = requireEnv(this.ctx.env, "ELEVENLABS_API_KEY", "ElevenLabs API key");
    const voiceId = this.ctx.config.voice.name ?? String(this.o.voiceId ?? "");
    if (!voiceId) throw new Error("elevenlabs needs voice.name set to a voice id from your ElevenLabs account");
    const res = await fetchWithTimeout(this.ctx.fetch, `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, {
      method: "POST",
      headers: { "xi-api-key": key, "content-type": "application/json", accept: "audio/mpeg" },
      body: JSON.stringify({ text, model_id: String(this.o.model ?? "eleven_multilingual_v2") }),
    });
    if (!res.ok) throw new Error(`ElevenLabs HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const out = `${outBase}.mp3`;
    write(out, Buffer.from(await res.arrayBuffer()));
    return finish(out);
  }
}

/** Piper: fully local neural TTS. Set voice.name (or options.model / PIPER_MODEL) to a downloaded .onnx voice file. */
export class PiperTts implements TtsProvider {
  constructor(private o: Record<string, unknown>, private ctx: Ctx) {}
  async synthesize(text: string, outBase: string): Promise<VoiceResult> {
    const bin = String(this.o.bin ?? this.ctx.env.PIPER_BIN ?? "piper");
    const model = String(this.ctx.config.voice.name ?? this.o.model ?? this.ctx.env.PIPER_MODEL ?? "");
    if (!model || !model.endsWith(".onnx")) throw new Error("piper needs voice.name (or PIPER_MODEL) set to the path of a .onnx voice model");
    const out = `${outBase}.wav`;
    let r;
    try {
      r = await exec(bin, ["--model", model, "--output_file", out], { input: text, timeoutMs: 120_000 });
    } catch (e) {
      throw new Error(`piper not available (${(e as Error).message})`);
    }
    if (r.code !== 0 || !existsSync(out)) throw new Error(`piper failed: ${r.stderr.trim().slice(-200)}`);
    return finish(out);
  }
}

/** espeak-ng: robotic but fully offline and widely packaged. */
export class EspeakTts implements TtsProvider {
  constructor(private o: Record<string, unknown>, private ctx: Ctx) {}
  async synthesize(text: string, outBase: string): Promise<VoiceResult> {
    const out = `${outBase}.wav`;
    const lang = this.ctx.config.voice.name ?? this.ctx.config.language;
    let r;
    try {
      r = await exec("espeak-ng", ["-v", lang, "-s", String(this.o.speed ?? 160), "-w", out, "--stdin"], { input: text, timeoutMs: 60_000 });
    } catch (e) {
      throw new Error(`espeak-ng not installed (${(e as Error).message})`);
    }
    if (r.code !== 0 || !existsSync(out)) throw new Error(`espeak-ng failed: ${r.stderr.trim().slice(-200)}`);
    return finish(out);
  }
}

/** Silent track whose length is estimated from the word count. Lets the pipeline run with zero setup. */
export class SilentTts implements TtsProvider {
  constructor(private o: Record<string, unknown>) {}
  async synthesize(text: string, outBase: string): Promise<VoiceResult> {
    const words = text.trim().split(/\s+/).filter(Boolean).length;
    const wps = Number(this.o.wordsPerSecond ?? 2.6);
    const dur = Math.max(1.5, words / wps + 0.4);
    const out = `${outBase}.wav`;
    const r = await exec("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono", "-t", dur.toFixed(3), "-c:a", "pcm_s16le", out]);
    if (r.code !== 0) throw new Error(`ffmpeg could not create silence: ${r.stderr.trim().slice(-200)}`);
    return { path: out, durationSec: dur, silent: true };
  }
}

/** Tries edge-tts, piper, espeak-ng in order (skipping unavailable ones), then silence. */
export class AutoTts implements TtsProvider {
  private chain: { id: string; make: () => TtsProvider }[];
  private pinned?: string;
  constructor(private o: Record<string, unknown>, private ctx: Ctx) {
    const order = (Array.isArray(o.order) ? (o.order as string[]) : ["edge-tts", "piper", "espeak-ng", "silent"]).map(String);
    const makers: Record<string, () => TtsProvider> = {
      "edge-tts": () => new EdgeTts(o, ctx),
      piper: () => new PiperTts(o, ctx),
      "espeak-ng": () => new EspeakTts(o, ctx),
      silent: () => new SilentTts(o),
    };
    this.chain = order.filter((id) => makers[id]).map((id) => ({ id, make: makers[id]! }));
  }
  async synthesize(text: string, outBase: string): Promise<VoiceResult> {
    const list = this.pinned ? this.chain.filter((c) => c.id === this.pinned) : this.chain;
    const errors: string[] = [];
    for (const c of list) {
      try {
        const r = await c.make().synthesize(text, outBase);
        if (this.pinned !== c.id) {
          this.pinned = c.id; // stick with whichever worked so all scenes share a voice
          this.ctx.log.info(`voice: using ${c.id}${r.silent ? " (silent track; install edge-tts, piper or espeak-ng for speech)" : ""}`);
        }
        return r;
      } catch (e) {
        errors.push(`${c.id}: ${(e as Error).message}`);
        this.ctx.log.debug(`tts ${c.id} unavailable: ${(e as Error).message}`);
      }
    }
    throw new Error(`No TTS provider worked:\n  ${errors.join("\n  ")}`);
  }
}

export { hasBinary };
