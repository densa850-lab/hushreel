import { describe, expect, it } from "vitest";
import { isRepeat, similarity, StateStore } from "../src/state.js";
import { scheduleToCron, startScheduler } from "../src/scheduler.js";
import { parseConfig } from "../src/config/load.js";
import { silentLogger } from "../src/util.js";
import { tmp } from "./helpers.js";

describe("state and repeat detection", () => {
  it("detects near-duplicate topics", () => {
    expect(similarity("Why Venus spins backwards", "why venus spins backwards")).toBe(1);
    expect(isRepeat("Why Venus spins backwards", ["Why does Venus spin backwards"])).toBe(true);
    expect(isRepeat("Saturn would float in water", ["Why Venus spins backwards"])).toBe(false);
  });

  it("persists history and excludes dry runs from used topics by default", () => {
    const s = new StateStore(tmp());
    expect(s.load().history).toEqual([]);
    const base = { at: "2026-11-28T00:00:00Z", title: "t", videoPath: "/x.mp4", published: false };
    s.add({ ...base, topic: "real topic", dryRun: false });
    s.add({ ...base, topic: "dry topic", dryRun: true });
    expect(s.usedTopics()).toEqual(["real topic"]);
    expect(s.usedTopics(true)).toEqual(["real topic", "dry topic"]);
    expect(new StateStore(s.path.replace(/\/state\.json$/, "")).load().history).toHaveLength(2);
  });
});

describe("scheduler", () => {
  const cfg = (schedule: object) => parseConfig({ niche: "space facts", schedule });
  it("maps daily, twice-daily and cron", () => {
    expect(scheduleToCron(cfg({ frequency: "daily" }).schedule)).toEqual(["0 9 * * *"]);
    expect(scheduleToCron(cfg({ frequency: "daily", times: ["07:30"] }).schedule)).toEqual(["30 7 * * *"]);
    expect(scheduleToCron(cfg({ frequency: "twice-daily" }).schedule)).toEqual(["0 9 * * *", "0 18 * * *"]);
    expect(scheduleToCron(cfg({ frequency: "twice-daily", times: ["08:05", "20:45"] }).schedule)).toEqual(["5 8 * * *", "45 20 * * *"]);
    expect(scheduleToCron(cfg({ frequency: "cron", cron: ["0 */6 * * *"] }).schedule)).toEqual(["0 */6 * * *"]);
  });

  it("starts and stops without firing, and rejects invalid cron", () => {
    let runs = 0;
    const h = startScheduler(cfg({ frequency: "twice-daily", timezone: "Asia/Kolkata" }), async () => void runs++, silentLogger);
    expect(h.expressions).toHaveLength(2);
    h.stop();
    expect(runs).toBe(0);
    expect(() => startScheduler(cfg({ frequency: "cron", cron: ["not a cron"] }), async () => {}, silentLogger)).toThrow(/invalid cron/);
  });
});
