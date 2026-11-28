import type { Config } from "./config/schema.js";

export interface Scene {
  /** Text spoken during this scene. */
  narration: string;
  /** Prompt for image generators (art style is appended by the pipeline). */
  visualPrompt: string;
  /** Short search keywords for stock providers. */
  keywords: string[];
}

export interface Script {
  title: string;
  description: string;
  tags: string[];
  scenes: Scene[];
}

export interface Logger {
  info(msg: string): void;
  warn(msg: string): void;
  debug(msg: string): void;
}

/** Shared context handed to every provider factory and call. */
export interface Ctx {
  config: Config;
  env: NodeJS.ProcessEnv;
  /** Injectable for tests. Defaults to global fetch. */
  fetch: typeof fetch;
  log: Logger;
  /** Scratch directory for the current run. */
  workDir: string;
}

export interface TopicProvider {
  next(args: { history: string[]; script?: ScriptProvider }): Promise<string>;
}

export interface ScriptProvider {
  generateScript(topic: string): Promise<Script>;
  suggestTopics?(count: number, history: string[]): Promise<string[]>;
}

export interface VoiceResult {
  path: string;
  durationSec: number;
  /** True when no speech was produced (silent fallback). */
  silent?: boolean;
}

export interface TtsProvider {
  /** Synthesize `text` into an audio file at `outPath` (extension is chosen by the provider, returned in `path`). */
  synthesize(text: string, outBase: string): Promise<VoiceResult>;
}

export interface VisualResult {
  path: string;
  /** Short attribution/credit string, if the source asks for one. */
  credit?: string;
}

export interface VisualProvider {
  generate(args: { scene: Scene; index: number; prompt: string; outBase: string; seed: number; width: number; height: number }): Promise<VisualResult>;
}

export interface WordTiming {
  word: string;
  start: number;
  end: number;
}

export interface CaptionProvider {
  /** Returns word timings relative to the start of the given audio/text. */
  align(args: { text: string; audioPath?: string; durationSec: number }): Promise<WordTiming[]>;
}

export interface PublishInput {
  videoPath: string;
  script: Script;
  topic: string;
  thumbnailPath?: string;
}

export interface PublishResult {
  published: boolean;
  id?: string;
  url?: string;
  note?: string;
}

export interface Publisher {
  publish(input: PublishInput): Promise<PublishResult>;
}

export type Factory<T> = (options: Record<string, unknown>, ctx: Ctx) => T;
