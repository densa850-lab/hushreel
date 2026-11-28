import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import type { Logger } from "./types.js";

export interface ExecResult {
  code: number;
  stdout: string;
  stderr: string;
}

/** Run a binary without a shell. Never throws on non-zero exit; throws if the binary is missing. */
export function exec(cmd: string, args: string[], opts: { cwd?: string; input?: string; timeoutMs?: number } = {}): Promise<ExecResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: opts.cwd, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = opts.timeoutMs
      ? setTimeout(() => {
          child.kill("SIGKILL");
          reject(new Error(`${cmd} timed out after ${opts.timeoutMs}ms`));
        }, opts.timeoutMs)
      : undefined;
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", (e) => {
      if (timer) clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      resolve({ code: code ?? -1, stdout, stderr });
    });
    child.stdin.on("error", () => {});
    child.stdin.end(opts.input ?? "");
  });
}

export async function hasBinary(cmd: string, versionArg = "--version"): Promise<boolean> {
  try {
    const r = await exec(cmd, [versionArg], { timeoutMs: 10_000 });
    return r.code === 0 || r.stdout.length + r.stderr.length > 0;
  } catch {
    return false;
  }
}

export async function probeDuration(path: string): Promise<number> {
  const r = await exec("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", path]);
  const d = parseFloat(r.stdout.trim());
  if (r.code !== 0 || !Number.isFinite(d)) throw new Error(`ffprobe could not read duration of ${path}: ${r.stderr.trim()}`);
  return d;
}

export function ensureDir(path: string): string {
  mkdirSync(path, { recursive: true });
  return path;
}

export function slugify(s: string, max = 48): string {
  const slug = s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/g, "");
  return slug || "untitled";
}

/** Small deterministic PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export const consoleLogger: Logger = {
  info: (m) => console.log(m),
  warn: (m) => console.warn(`warn: ${m}`),
  debug: (m) => {
    if (process.env.HUSHREEL_DEBUG) console.log(`debug: ${m}`);
  },
};

export const silentLogger: Logger = { info() {}, warn() {}, debug() {} };

export async function fetchWithTimeout(f: typeof fetch, url: string, init: RequestInit = {}, ms = 120_000): Promise<Response> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    return await f(url, { ...init, signal: ctl.signal });
  } finally {
    clearTimeout(t);
  }
}

export function requireEnv(env: NodeJS.ProcessEnv, name: string, why: string): string {
  const v = env[name];
  if (!v) throw new Error(`${name} is not set (${why}). Add it to your environment or .env file.`);
  return v;
}
