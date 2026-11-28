import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { ensureDir } from "./util.js";

export interface HistoryEntry {
  at: string;
  topic: string;
  title: string;
  videoPath: string;
  dryRun: boolean;
  published: boolean;
  url?: string;
}

export interface State {
  version: 1;
  history: HistoryEntry[];
}

const tokens = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2)
      .map((w) => (w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w)), // naive plural stem
  );

/** Jaccard similarity of word sets. */
export function similarity(a: string, b: string): number {
  const A = tokens(a);
  const B = tokens(b);
  if (A.size === 0 || B.size === 0) return a.trim().toLowerCase() === b.trim().toLowerCase() ? 1 : 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}

export function isRepeat(topic: string, history: string[], threshold = 0.7): boolean {
  return history.some((h) => similarity(topic, h) >= threshold);
}

export class StateStore {
  readonly path: string;
  constructor(outputDir: string) {
    ensureDir(outputDir);
    this.path = join(outputDir, "state.json");
  }

  load(): State {
    if (!existsSync(this.path)) return { version: 1, history: [] };
    try {
      const s = JSON.parse(readFileSync(this.path, "utf8")) as State;
      if (s.version === 1 && Array.isArray(s.history)) return s;
    } catch {
      /* fall through */
    }
    throw new Error(`State file ${this.path} is unreadable. Fix or delete it (it only stores topic history).`);
  }

  /** Topics that count as already used. Dry-run topics are excluded unless includeDryRun. */
  usedTopics(includeDryRun = false): string[] {
    return this.load()
      .history.filter((h) => includeDryRun || !h.dryRun)
      .map((h) => h.topic);
  }

  add(entry: HistoryEntry): void {
    const s = this.load();
    s.history.push(entry);
    const tmp = `${this.path}.tmp`;
    writeFileSync(tmp, JSON.stringify(s, null, 2));
    renameSync(tmp, this.path);
  }
}
