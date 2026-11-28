import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseConfig } from "../src/config/load.js";
import type { Ctx } from "../src/types.js";
import { silentLogger } from "../src/util.js";

export const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0 && spawnSync("ffprobe", ["-version"]).status === 0;
export const tmp = (p = "hushreel-test-") => mkdtempSync(join(tmpdir(), p));

export function makeCtx(raw: Record<string, unknown> = {}, env: NodeJS.ProcessEnv = {}, f?: typeof fetch): Ctx {
  return {
    config: parseConfig({ niche: "space facts", ...raw }),
    env,
    fetch: f ?? (async () => {
      throw new Error("network call attempted in a test");
    }),
    log: silentLogger,
    workDir: tmp(),
  };
}
