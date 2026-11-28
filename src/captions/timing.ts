import type { WordTiming } from "../types.js";

/** Estimate per-word timing by distributing `durationSec` over words, weighting by length and punctuation pauses. */
export function estimateWordTimings(text: string, durationSec: number, offset = 0): WordTiming[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0 || durationSec <= 0) return [];
  const weight = (w: string) => {
    const letters = w.replace(/[^\p{L}\p{N}]/gu, "").length;
    let x = 1 + letters * 0.6;
    if (/[.!?]$/.test(w)) x += 3;
    else if (/[,;:]$/.test(w)) x += 1.5;
    return x;
  };
  const weights = words.map(weight);
  const total = weights.reduce((a, b) => a + b, 0);
  const out: WordTiming[] = [];
  let t = offset;
  words.forEach((word, i) => {
    const d = (weights[i]! / total) * durationSec;
    out.push({ word, start: round(t), end: round(t + d) });
    t += d;
  });
  return out;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

export interface CaptionChunk {
  start: number;
  end: number;
  words: WordTiming[];
}

/** Group words into short on-screen chunks (max words / max chars), breaking after sentence punctuation. */
export function chunkWords(words: WordTiming[], maxWords = 4, maxChars = 22): CaptionChunk[] {
  const chunks: CaptionChunk[] = [];
  let cur: WordTiming[] = [];
  const flush = () => {
    if (cur.length) {
      chunks.push({ start: cur[0]!.start, end: cur[cur.length - 1]!.end, words: cur });
      cur = [];
    }
  };
  for (const w of words) {
    const chars = [...cur, w].map((x) => x.word).join(" ").length;
    if (cur.length >= maxWords || (cur.length > 0 && chars > maxChars)) flush();
    cur.push(w);
    if (/[.!?]$/.test(w.word) || (/[,;:]$/.test(w.word) && cur.length >= 2)) flush();
  }
  flush();
  // Close tiny gaps so captions do not flicker.
  for (let i = 0; i < chunks.length - 1; i++) {
    const gap = chunks[i + 1]!.start - chunks[i]!.end;
    if (gap > 0 && gap < 0.25) chunks[i]!.end = chunks[i + 1]!.start;
  }
  return chunks;
}

export function srtTime(sec: number): string {
  const ms = Math.round(sec * 1000);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const r = ms % 1000;
  const p = (n: number, l = 2) => String(n).padStart(l, "0");
  return `${p(h)}:${p(m)}:${p(s)},${p(r, 3)}`;
}

export function toSrt(chunks: CaptionChunk[]): string {
  return (
    chunks
      .map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.words.map((w) => w.word).join(" ")}\n`)
      .join("\n") 
  );
}

function assTime(sec: number): string {
  const cs = Math.round(sec * 100);
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(c).padStart(2, "0")}`;
}

const assEscape = (s: string) => s.replace(/\\/g, "\\\\").replace(/[{}]/g, "").replace(/\n/g, " ");

export interface AssOptions {
  width: number;
  height: number;
  font: string;
  fontSize?: number;
  /** Distance from the bottom edge in px. */
  marginV?: number;
}

/** ASS subtitles with a karaoke-style highlight: words fill yellow as they are spoken. */
export function toAss(chunks: CaptionChunk[], o: AssOptions): string {
  const size = o.fontSize ?? Math.round(o.height * 0.045);
  const marginV = o.marginV ?? Math.round(o.height * 0.22);
  const head = `[Script Info]
ScriptType: v4.00+
PlayResX: ${o.width}
PlayResY: ${o.height}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,${o.font},${size},&H0000E6FF,&H00FFFFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,${Math.max(3, Math.round(size / 12))},2,2,${Math.round(o.width * 0.08)},${Math.round(o.width * 0.08)},${marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  const lines = chunks.map((c) => {
    // \kf karaoke fill: words sweep from SecondaryColour (white) to PrimaryColour (yellow) as they are spoken.
    const text = c.words
      .map((w, i) => {
        const next = c.words[i + 1];
        const endT = next ? next.start : c.end;
        const cs = Math.max(1, Math.round((endT - w.start) * 100));
        return `{\\kf${cs}}${assEscape(w.word)}`;
      })
      .join(" ");
    return `Dialogue: 0,${assTime(c.start)},${assTime(c.end)},Default,,0,0,0,,${text}`;
  });
  return head + lines.join("\n") + "\n";
}
