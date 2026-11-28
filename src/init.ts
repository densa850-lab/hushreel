import { existsSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

export const DEFAULT_CONFIG_YAML = `# hushreel config. Edit, then try:  hushreel run --dry-run
niche: space facts
language: en
artStyle: "cinematic deep-space illustration, rich colour, dramatic lighting, vertical composition"

voice:
  # name: en-US-AriaNeural   # edge-tts voice, elevenlabs voice id, or path to a piper .onnx model
  rate: "+0%"

video:
  targetSeconds: 35
  ambientBed: true          # quiet synthesized drone under the voice

schedule:
  frequency: daily          # daily | twice-daily | cron
  times: ["09:00"]          # use two times for twice-daily
  timezone: Asia/Kolkata

providers:
  topic: builtin            # builtin | list | llm
  script: template          # template | openai | gemini | ollama
  tts: auto                 # auto | edge-tts | elevenlabs | piper | espeak-ng | silent
  visuals: cards            # cards | a1111 | comfyui | pexels | image-url
  captions: estimate        # estimate | whisper
  publisher: dry-run        # dry-run | youtube (instagram and tiktok are stubs)

youtube:
  privacyStatus: private    # keep private until you have checked the result
  madeForKids: false
  containsSyntheticMedia: true   # disclose AI-generated or altered content
  categoryId: "27"
  tags: []

outputDir: ./output
`;

export function initProject(dir: string, force = false): string[] {
  mkdirSync(dir, { recursive: true });
  const written: string[] = [];
  const cfg = join(dir, "hushreel.config.yaml");
  if (!existsSync(cfg) || force) {
    writeFileSync(cfg, DEFAULT_CONFIG_YAML);
    written.push(cfg);
  }
  const env = join(dir, ".env.example");
  if (!existsSync(env) || force) {
    writeFileSync(
      env,
      "# Copy to .env (never commit it) and fill in only what you use.\nOPENAI_API_KEY=\nGEMINI_API_KEY=\nOLLAMA_HOST=http://127.0.0.1:11434\nELEVENLABS_API_KEY=\nPEXELS_API_KEY=\nA1111_URL=http://127.0.0.1:7860\nCOMFYUI_URL=http://127.0.0.1:8188\nYOUTUBE_CLIENT_ID=\nYOUTUBE_CLIENT_SECRET=\n",
    );
    written.push(env);
  }
  return written;
}
