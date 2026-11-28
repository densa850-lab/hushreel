import { Registry } from "../registry.js";
import type { CaptionProvider, Publisher, ScriptProvider, TopicProvider, TtsProvider, VisualProvider } from "../types.js";
import { EstimateCaptions, WhisperCaptions } from "../captions/providers.js";
import { DryRunPublisher } from "../publishers/dry-run.js";
import { InstagramPublisher, TiktokPublisher } from "../publishers/stubs.js";
import { YoutubePublisher } from "../publishers/youtube.js";
import { GeminiClient, LlmScriptProvider, OllamaClient, OpenAiClient } from "./llm/clients.js";
import { TemplateScriptProvider } from "./llm/template.js";
import { AutoTts, EdgeTts, ElevenLabsTts, EspeakTts, PiperTts, SilentTts } from "./tts/index.js";
import { BuiltinTopics, ListTopics, LlmTopics } from "./topics/index.js";
import { CardsVisuals } from "./visuals/cards.js";
import { A1111Visuals, ComfyUiVisuals, ImageUrlVisuals, PexelsVisuals } from "./visuals/remote.js";

export interface Registries {
  topic: Registry<TopicProvider>;
  script: Registry<ScriptProvider>;
  tts: Registry<TtsProvider>;
  visuals: Registry<VisualProvider>;
  captions: Registry<CaptionProvider>;
  publisher: Registry<Publisher>;
}

/** Fresh registries with every built-in provider. Add your own with `registries.<stage>.register(...)`. */
export function createRegistries(): Registries {
  const topic = new Registry<TopicProvider>("topic")
    .register("builtin", "offline bank of demo topics (space facts)", (_o, ctx) => new BuiltinTopics(ctx))
    .register("list", "topics from options.topics in the config", (o) => new ListTopics(Array.isArray(o.topics) ? o.topics.map(String) : []))
    .register("llm", "ask the script provider (LLM) for fresh topics", (o, ctx) => new LlmTopics(ctx, Number(o.count ?? 8)));

  const script = new Registry<ScriptProvider>("script")
    .register("template", "offline, no key: bundled demo scripts + generic placeholder", (_o, ctx) => new TemplateScriptProvider(ctx))
    .register("openai", "OpenAI or any OpenAI-compatible API (OPENAI_API_KEY)", (o, ctx) => new LlmScriptProvider(new OpenAiClient(o, ctx), ctx))
    .register("gemini", "Google Gemini API (GEMINI_API_KEY)", (o, ctx) => new LlmScriptProvider(new GeminiClient(o, ctx), ctx))
    .register("ollama", "local Ollama server (OLLAMA_HOST)", (o, ctx) => new LlmScriptProvider(new OllamaClient(o, ctx), ctx));

  const tts = new Registry<TtsProvider>("tts")
    .register("auto", "first working of edge-tts, piper, espeak-ng, then silence", (o, ctx) => new AutoTts(o, ctx))
    .register("edge-tts", "free, no key (pip install edge-tts)", (o, ctx) => new EdgeTts(o, ctx))
    .register("elevenlabs", "ElevenLabs API (ELEVENLABS_API_KEY)", (o, ctx) => new ElevenLabsTts(o, ctx))
    .register("piper", "local Piper voices (.onnx)", (o, ctx) => new PiperTts(o, ctx))
    .register("espeak-ng", "offline robotic voice", (o, ctx) => new EspeakTts(o, ctx))
    .register("silent", "silent track (timing only)", (o) => new SilentTts(o));

  const visuals = new Registry<VisualProvider>("visuals")
    .register("cards", "offline procedural art, no key", (o, ctx) => new CardsVisuals(o, ctx))
    .register("a1111", "local AUTOMATIC1111/Forge API (A1111_URL)", (o, ctx) => new A1111Visuals(o, ctx))
    .register("comfyui", "local ComfyUI API (COMFYUI_URL, needs a checkpoint)", (o, ctx) => new ComfyUiVisuals(o, ctx))
    .register("pexels", "Pexels stock photos (PEXELS_API_KEY)", (o, ctx) => new PexelsVisuals(o, ctx))
    .register("image-url", "any image API via a URL template", (o, ctx) => new ImageUrlVisuals(o, ctx));

  const captions = new Registry<CaptionProvider>("captions")
    .register("estimate", "word timing estimated from audio length", () => new EstimateCaptions())
    .register("whisper", "word timestamps via the whisper CLI (falls back to estimate)", (o, ctx) => new WhisperCaptions(String(o.model ?? "base"), ctx.config.language.split("-")[0]));

  const publisher = new Registry<Publisher>("publisher")
    .register("dry-run", "writes a payload preview, never uploads", (_o, ctx) => new DryRunPublisher(ctx))
    .register("youtube", "YouTube Data API v3 with your own OAuth", (_o, ctx) => new YoutubePublisher(ctx))
    .register("instagram", "stub: official Graph API, not implemented in v0.1", () => new InstagramPublisher())
    .register("tiktok", "stub: official Content Posting API, not implemented in v0.1", () => new TiktokPublisher());

  return { topic, script, tts, visuals, captions, publisher };
}
