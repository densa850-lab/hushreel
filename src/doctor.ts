import type { Config } from "./config/schema.js";
import { exec, hasBinary } from "./util.js";
import { loadToken } from "./publishers/youtube-auth.js";

export interface Check {
  name: string;
  status: "ok" | "warn" | "fail";
  detail: string;
}

const KEYS: { env: string; for: string }[] = [
  { env: "OPENAI_API_KEY", for: "script: openai" },
  { env: "GEMINI_API_KEY", for: "script: gemini" },
  { env: "ELEVENLABS_API_KEY", for: "tts: elevenlabs" },
  { env: "PEXELS_API_KEY", for: "visuals: pexels" },
  { env: "YOUTUBE_CLIENT_ID", for: "publisher: youtube" },
  { env: "YOUTUBE_CLIENT_SECRET", for: "publisher: youtube" },
];

export async function runDoctor(config: Config | undefined, env: NodeJS.ProcessEnv = process.env): Promise<Check[]> {
  const out: Check[] = [];
  const major = Number(process.versions.node.split(".")[0]);
  out.push({ name: "node", status: major >= 20 ? "ok" : "fail", detail: `v${process.versions.node} (need >= 20)` });

  const ff = await exec("ffmpeg", ["-hide_banner", "-version"]).catch(() => undefined);
  if (!ff || ff.code !== 0) {
    out.push({ name: "ffmpeg", status: "fail", detail: "not found. Install ffmpeg (apt install ffmpeg / brew install ffmpeg)" });
  } else {
    out.push({ name: "ffmpeg", status: "ok", detail: ff.stdout.split("\n")[0] ?? "" });
    const filters = (await exec("ffmpeg", ["-hide_banner", "-filters"])).stdout;
    const enc = (await exec("ffmpeg", ["-hide_banner", "-encoders"])).stdout;
    for (const f of ["ass", "zoompan", "concat", "amix"]) {
      out.push({ name: `ffmpeg filter ${f}`, status: new RegExp(`\\s${f}\\s`).test(filters) ? "ok" : "fail", detail: "" });
    }
    out.push({ name: "ffmpeg libx264", status: /libx264/.test(enc) ? "ok" : "fail", detail: "" });
    out.push({ name: "ffmpeg aac", status: /\saac\s/.test(enc) ? "ok" : "fail", detail: "" });
  }
  out.push({ name: "ffprobe", status: (await hasBinary("ffprobe", "-version")) ? "ok" : "fail", detail: "" });

  const opt: [string, string, string][] = [
    ["edge-tts", "--version", "free TTS (pip install edge-tts)"],
    ["piper", "--help", "local TTS"],
    ["espeak-ng", "--version", "offline fallback TTS"],
    ["whisper", "--help", "optional: accurate caption timing"],
  ];
  for (const [bin, arg, what] of opt) {
    const ok = await hasBinary(bin, arg);
    out.push({ name: bin, status: ok ? "ok" : "warn", detail: ok ? what : `not found (${what}; optional)` });
  }

  for (const k of KEYS) {
    out.push({ name: k.env, status: env[k.env] ? "ok" : "warn", detail: env[k.env] ? "set" : `not set (needed for ${k.for}; optional)` });
  }
  out.push({ name: "youtube token", status: loadToken(env) ? "ok" : "warn", detail: loadToken(env) ? "found in config dir" : 'none yet (run "hushreel auth youtube" before real uploads)' });

  if (config) {
    out.push({ name: "config", status: "ok", detail: `niche "${config.niche}", publisher ${config.providers.publisher.id}, ${config.youtube.privacyStatus}` });
    if (config.providers.publisher.id !== "dry-run" && config.youtube.containsSyntheticMedia === false) {
      out.push({ name: "AI disclosure", status: "warn", detail: "youtube.containsSyntheticMedia is false. Set it true if your video contains realistic AI-generated or altered content." });
    }
  }
  return out;
}
