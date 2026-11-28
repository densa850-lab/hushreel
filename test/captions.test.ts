import { describe, expect, it } from "vitest";
import { chunkWords, estimateWordTimings, srtTime, toAss, toSrt } from "../src/captions/timing.js";

describe("word timing", () => {
  const text = "Venus spins backwards, so the Sun rises in the west.";
  const w = estimateWordTimings(text, 4.5, 10);

  it("covers the whole duration with ordered, gap-free words", () => {
    expect(w).toHaveLength(10);
    expect(w[0]!.start).toBeCloseTo(10, 3);
    expect(w.at(-1)!.end).toBeCloseTo(14.5, 2);
    for (let i = 1; i < w.length; i++) {
      expect(w[i]!.start).toBeGreaterThanOrEqual(w[i - 1]!.end - 0.002);
      expect(w[i]!.end).toBeGreaterThan(w[i]!.start);
    }
  });

  it("gives punctuation a longer pause and long words more time", () => {
    const x = estimateWordTimings("a extraordinarily b.", 6);
    const d = (i: number) => x[i]!.end - x[i]!.start;
    expect(d(1)).toBeGreaterThan(d(0));
    expect(d(2)).toBeGreaterThan(d(0));
  });

  it("handles empty text", () => {
    expect(estimateWordTimings("   ", 3)).toEqual([]);
  });
});

describe("chunks, SRT and ASS", () => {
  const w = estimateWordTimings("One two three four five six seven. Eight nine ten.", 6);
  const chunks = chunkWords(w, 4, 30);

  it("limits chunk size and breaks at sentence ends", () => {
    expect(chunks.every((c) => c.words.length <= 4)).toBe(true);
    const flat = chunks.map((c) => c.words.map((x) => x.word).join(" "));
    expect(flat.some((s) => s.endsWith("seven."))).toBe(true);
    expect(chunks.flatMap((c) => c.words)).toHaveLength(w.length);
  });

  it("formats SRT times and blocks", () => {
    expect(srtTime(3723.456)).toBe("01:02:03,456");
    const srt = toSrt(chunks);
    expect(srt).toMatch(/^1\n00:00:00,000 --> /);
    expect(srt.match(/-->/g)).toHaveLength(chunks.length);
  });

  it("writes a valid ASS file with karaoke tags", () => {
    const ass = toAss(chunks, { width: 1080, height: 1920, font: "DejaVu Sans" });
    expect(ass).toContain("PlayResX: 1080");
    expect(ass).toContain("PlayResY: 1920");
    expect(ass).toContain("[Events]");
    expect(ass.match(/^Dialogue:/gm)).toHaveLength(chunks.length);
    expect(ass).toMatch(/\{\\kf\d+\}One/);
  });

  it("escapes braces so text cannot inject ASS override tags", () => {
    const c = chunkWords([{ word: "{\\an8}hi", start: 0, end: 1 }]);
    expect(toAss(c, { width: 100, height: 100, font: "X" })).not.toContain("{\\an8}");
  });
});
