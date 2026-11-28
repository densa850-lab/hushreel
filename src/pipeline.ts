import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Config } from "./config/schema.js";
import { assemble, probeVideo, type AssembleScene, type VideoFacts } from "./assemble/ffmpeg.js";
import { chunkWords, toAss, toSrt } from "./captions/timing.js";
import { createRegistries, type Registries } from "./providers/index.js";
import { CardsVisuals } from "./providers/visuals/cards.js";
import { StateStore } from "./state.js";
import type { Ctx, Logger, PublishResult, Script, WordTiming } from "./types.js";
import { consoleLogger, ensureDir, hashString, slugify } from "./util.js";

export interface RunOptions {
  config: Config;
  /** When true: make the MP4 locally, write a payload preview, never upload. */
  dryRun: boolean;
  /** Override topic selection. */
  topic?: string;
  registries?: Registries;
  env?: NodeJS.ProcessEnv;
  fetch?: typeof fetch;
  log?: Logger;
  /** Base directory for relative outputDir. Defaults to cwd. */
  cwd?: string;
  /** libx264 preset, "ultrafast" speeds up tests. */
  preset?: string;
}

export interface RunResult {
  runDir: string;
  videoPath: string;
  topic: string;
  script: Script;
  facts: VideoFacts;
  publish: PublishResult;
  dryRun: boolean;
  credits: string[];
  silentVoice: boolean;
}

const TAIL_SEC = 0.35;
const END_SEC = 0.9;

export async function runPipeline(opts: RunOptions): Promise<RunResult> {
  const { config, dryRun } = opts;
  const log = opts.log ?? consoleLogger;
  const regs = opts.registries ?? createRegistries();
  const outputDir = resolve(opts.cwd ?? process.cwd(), config.outputDir);
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "").replace("T", "-");
  const ctx: Ctx = { config, env: opts.env ?? process.env, fetch: opts.fetch ?? globalThis.fetch, log, workDir: "" };
  const state = new StateStore(outputDir);

  // 1. topic
  const scriptProvider = regs.script.create(config.providers.script.id, config.providers.script.options, ctx);
  const history = state.usedTopics(false);
  const topic =
    opts.topic ??
    (await regs.topic.create(config.providers.topic.id, config.providers.topic.options, ctx).next({ history, script: scriptProvider }));
  log.info(`topic: ${topic}`);

  const runDir = ensureDir(join(outputDir, "runs", `${stamp}-${slugify(topic, 32)}`));
  ctx.workDir = runDir;
  const audioDir = ensureDir(join(runDir, "audio"));
  const imageDir = ensureDir(join(runDir, "images"));

  // 2. script
  const script = await scriptProvider.generateScript(topic);
  log.info(`script: "${script.title}" (${script.scenes.length} scenes)`);
  writeFileSync(join(runDir, "script.json"), JSON.stringify({ topic, ...script }, null, 2));

  // 3-5. voice, visuals, captions per scene
  const tts = regs.tts.create(config.providers.tts.id, config.providers.tts.options, ctx);
  const visuals = regs.visuals.create(config.providers.visuals.id, config.providers.visuals.options, ctx);
  const fallbackVisuals = new CardsVisuals({}, ctx);
  const captioner = regs.captions.create(config.providers.captions.id, config.providers.captions.options, ctx);
  const { width, height, fps } = config.video;
  const baseSeed = hashString(topic);
  const scenes: AssembleScene[] = [];
  const words: WordTiming[] = [];
  const credits: string[] = [];
  let silentVoice = false;
  let cursor = 0;

  for (let i = 0; i < script.scenes.length; i++) {
    const sc = script.scenes[i]!;
    const tag = String(i + 1).padStart(2, "0");
    const voice = await tts.synthesize(sc.narration, join(audioDir, `scene-${tag}`));
    silentVoice ||= !!voice.silent;
    const prompt = `${sc.visualPrompt}, ${config.artStyle}`;
    const args = { scene: sc, index: i, prompt, outBase: join(imageDir, `scene-${tag}`), seed: baseSeed + i, width, height };
    let img;
    try {
      img = await visuals.generate(args);
    } catch (e) {
      log.warn(`visuals provider "${config.providers.visuals.id}" failed for scene ${i + 1} (${(e as Error).message}); using an offline card instead`);
      img = await fallbackVisuals.generate(args);
    }
    if (img.credit) credits.push(img.credit);
    const duration = voice.durationSec + (i === script.scenes.length - 1 ? END_SEC : TAIL_SEC);
    const w = await captioner.align({ text: sc.narration, audioPath: voice.path, durationSec: voice.durationSec });
    for (const t of w) words.push({ word: t.word, start: t.start + cursor, end: t.end + cursor });
    scenes.push({ image: img.path, audio: voice.path, durationSec: duration });
    cursor += duration;
    log.info(`scene ${i + 1}/${script.scenes.length}: ${voice.durationSec.toFixed(1)}s voice`);
  }

  if (cursor > 60) log.warn(`video is ${cursor.toFixed(0)}s long; keep Shorts under 60s unless you intend a longer one`);
  if (silentVoice) log.warn("no speech provider was available: the video has a silent voice track. Install edge-tts, piper or espeak-ng.");

  const chunks = chunkWords(words);
  writeFileSync(join(runDir, "captions.srt"), toSrt(chunks));
  const assPath = join(runDir, "captions.ass");
  writeFileSync(assPath, toAss(chunks, { width, height, font: config.video.captionFont }));

  // 6. assemble
  const videoPath = join(runDir, "video.mp4");
  log.info("assembling video with ffmpeg...");
  await assemble({ scenes, assPath, outPath: videoPath, width, height, fps, ambientBed: config.video.ambientBed, preset: opts.preset });
  const facts = await probeVideo(videoPath);
  log.info(`video: ${videoPath} (${facts.width}x${facts.height}, ${facts.durationSec.toFixed(1)}s)`);

  // 7. publish. A dry run can never reach a real publisher.
  const pubId = dryRun ? "dry-run" : config.providers.publisher.id;
  const publisher = regs.publisher.create(pubId, dryRun ? {} : config.providers.publisher.options, ctx);
  const publish = await publisher.publish({ videoPath, script, topic });
  log.info(publish.published ? `published: ${publish.url ?? publish.id}` : `not published. ${publish.note ?? ""}`);

  writeFileSync(join(runDir, "meta.json"), JSON.stringify({ topic, title: script.title, dryRun, credits, facts, publish }, null, 2));
  state.add({ at: new Date().toISOString(), topic, title: script.title, videoPath, dryRun, published: publish.published, url: publish.url });
  return { runDir, videoPath, topic, script, facts, publish, dryRun, credits, silentVoice };
}
