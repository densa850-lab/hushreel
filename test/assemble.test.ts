import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { assemble, buildFilterGraph, probeVideo, zoompanExpr } from "../src/assemble/ffmpeg.js";
import { chunkWords, estimateWordTimings, toAss } from "../src/captions/timing.js";
import { parseConfig } from "../src/config/load.js";
import { runPipeline } from "../src/pipeline.js";
import { SilentTts } from "../src/providers/tts/index.js";
import { renderCard } from "../src/providers/visuals/cards.js";
import { encodePng } from "../src/providers/visuals/png.js";
import { hasFfmpeg, tmp } from "./helpers.js";

describe("filter graph (pure)", () => {
  it("wires N scenes with captions and a bed", () => {
    const scenes = [0, 1, 2].map((i) => ({ image: `i${i}.png`, audio: `a${i}.wav`, durationSec: 2 }));
    const g = buildFilterGraph({ scenes, assPath: "/x/captions.ass", outPath: "o.mp4", width: 1080, height: 1920, fps: 30, ambientBed: true });
    expect(g.filter).toContain("concat=n=3:v=1:a=0");
    expect(g.filter).toContain("ass=captions.ass");
    expect(g.filter).toContain("[6:a]"); // bed is input index 2N
    expect(g.filter).toContain("zoompan");
    expect(g.videoLabel).toBe("vout");
    expect(g.audioLabel).toBe("aout");
  });
  it("varies Ken Burns motion between scenes", () => {
    const set = new Set([0, 1, 2, 3].map((i) => JSON.stringify(zoompanExpr(i, 60))));
    expect(set.size).toBe(4);
  });
});

describe.skipIf(!hasFfmpeg)("ffmpeg assembly smoke test (offline)", () => {
  it("renders a short 9:16 H.264/AAC clip with burned captions", async () => {
    const dir = tmp();
    const W = 270, H = 480;
    const tts = new SilentTts({});
    const scenes = [];
    const texts = ["First little scene here.", "Second scene follows now."];
    let cursor = 0;
    const words = [];
    for (let i = 0; i < texts.length; i++) {
      const img = join(dir, `s${i}.png`);
      writeFileSync(img, encodePng(renderCard(W, H, 7 + i, 200 + i * 30), W, H));
      const v = await tts.synthesize(texts[i]!, join(dir, `a${i}`));
      words.push(...estimateWordTimings(texts[i]!, v.durationSec, cursor));
      scenes.push({ image: img, audio: v.path, durationSec: v.durationSec });
      cursor += v.durationSec;
    }
    const ass = join(dir, "captions.ass");
    writeFileSync(ass, toAss(chunkWords(words), { width: W, height: H, font: "DejaVu Sans" }));
    const out = join(dir, "out.mp4");
    const r = await assemble({ scenes, assPath: ass, outPath: out, width: W, height: H, fps: 30, ambientBed: true, preset: "ultrafast" });
    const f = await probeVideo(out);
    expect(f).toMatchObject({ width: W, height: H, videoCodec: "h264", audioCodec: "aac", pixFmt: "yuv420p" });
    expect(f.fps).toBeCloseTo(30, 1);
    expect(r.durationSec).toBeGreaterThan(cursor - 0.2);
    expect(r.durationSec).toBeLessThan(cursor + 0.5);
  });

  it("runs the full offline pipeline in dry-run mode and records history", async () => {
    const out = tmp();
    const config = parseConfig({ niche: "space facts", providers: { tts: "silent" }, video: { width: 216, height: 384, fps: 15, targetSeconds: 30 }, outputDir: out });
    const base = { config, dryRun: true, preset: "ultrafast", log: { info() {}, warn() {}, debug() {} }, fetch: (() => { throw new Error("network!"); }) as never };
    const a = await runPipeline(base);
    expect(a.facts).toMatchObject({ width: 216, height: 384, videoCodec: "h264" });
    expect(a.facts.durationSec).toBeGreaterThan(15);
    expect(a.publish.published).toBe(false);
    expect(a.silentVoice).toBe(true);
    // Dry runs do not consume topics, so a second dry run picks the same topic.
    const b = await runPipeline(base);
    expect(b.topic).toBe(a.topic);
    const c = await runPipeline({ ...base, topic: "Why Moon footprints last so long" });
    expect(c.script.title).toContain("Moon");
  });
});
