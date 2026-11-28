import { describe, expect, it } from "vitest";
import { parseConfig, ConfigError, loadConfig } from "../src/config/load.js";
import { DEFAULT_CONFIG_YAML } from "../src/init.js";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmp } from "./helpers.js";

describe("config validation", () => {
  it("applies defaults from a minimal config", () => {
    const c = parseConfig({ niche: "space facts" });
    expect(c.language).toBe("en");
    expect(c.providers.script).toEqual({ id: "template", options: {} });
    expect(c.providers.publisher.id).toBe("dry-run");
    expect(c.youtube.privacyStatus).toBe("private");
    expect(c.youtube.containsSyntheticMedia).toBe(true);
    expect(c.youtube.madeForKids).toBe(false);
    expect(c.video).toMatchObject({ width: 1080, height: 1920, fps: 30 });
  });

  it("accepts shorthand and object provider refs", () => {
    const c = parseConfig({ niche: "history", providers: { script: "ollama", visuals: { id: "pexels", options: { x: 1 } } } });
    expect(c.providers.script).toEqual({ id: "ollama", options: {} });
    expect(c.providers.visuals).toEqual({ id: "pexels", options: { x: 1 } });
    expect(c.providers.tts.id).toBe("auto");
  });

  it("rejects bad input with readable messages", () => {
    expect(() => parseConfig({})).toThrow(ConfigError);
    expect(() => parseConfig({ niche: "x" })).toThrow(/niche/);
    expect(() => parseConfig({ niche: "ok niche", schedule: { frequency: "hourly" } })).toThrow(/schedule\.frequency/);
    expect(() => parseConfig({ niche: "ok niche", schedule: { frequency: "twice-daily", times: ["09:00"] } })).toThrow(/exactly two/);
    expect(() => parseConfig({ niche: "ok niche", schedule: { frequency: "daily", times: ["25:00"] } })).toThrow(/HH:MM/);
    expect(() => parseConfig({ niche: "ok niche", schedule: { frequency: "cron" } })).toThrow(/cron/);
    expect(() => parseConfig({ niche: "ok niche", youtube: { privacyStatus: "everyone" } })).toThrow(/privacyStatus/);
  });

  it("the starter config written by `init` is valid", () => {
    const dir = tmp();
    const p = join(dir, "c.yaml");
    writeFileSync(p, DEFAULT_CONFIG_YAML);
    const c = loadConfig(p);
    expect(c.niche).toBe("space facts");
    expect(c.schedule.timezone).toBe("Asia/Kolkata");
  });

  it("loads JSON configs and reports missing files", () => {
    const dir = tmp();
    const p = join(dir, "c.json");
    writeFileSync(p, JSON.stringify({ niche: "cooking tips" }));
    expect(loadConfig(p).niche).toBe("cooking tips");
    expect(() => loadConfig(join(dir, "nope.yaml"))).toThrow(/not found/);
  });
});
