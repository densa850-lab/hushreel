#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Command } from "commander";
import { ConfigError, loadConfig, loadDotEnv } from "./config/load.js";
import { runDoctor } from "./doctor.js";
import { initProject } from "./init.js";
import { runPipeline } from "./pipeline.js";
import { createRegistries } from "./providers/index.js";
import { authorizeYoutube } from "./publishers/youtube-auth.js";
import { scheduleToCron, startScheduler } from "./scheduler.js";
import { StateStore } from "./state.js";
import { consoleLogger } from "./util.js";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
const DEFAULT_CONFIG = "hushreel.config.yaml";

function findConfig(p?: string): string {
  if (p) return p;
  for (const c of [DEFAULT_CONFIG, "hushreel.config.yml", "hushreel.config.json"]) if (existsSync(c)) return c;
  return DEFAULT_CONFIG;
}

const program = new Command();
program.name("hushreel").description("Faceless short-video autopilot: topic, script, voice, visuals, captions, ffmpeg, publish.").version(pkg.version);
program.option("-c, --config <path>", `config file (default ${DEFAULT_CONFIG})`);

function boot(): ReturnType<typeof loadConfig> {
  loadDotEnv(resolve(".env"));
  return loadConfig(findConfig(program.opts().config));
}

program
  .command("init [dir]")
  .description("write a starter config and .env.example")
  .option("--force", "overwrite existing files")
  .action((dir: string | undefined, o: { force?: boolean }) => {
    const written = initProject(resolve(dir ?? "."), !!o.force);
    console.log(written.length ? `Wrote:\n${written.map((w) => `  ${w}`).join("\n")}\nNext: hushreel doctor && hushreel run --dry-run` : "Nothing to do (files exist; use --force to overwrite).");
  });

program
  .command("run")
  .description("make one video. With --dry-run it is rendered locally and never posted")
  .option("--dry-run", "render the MP4 only; never upload")
  .option("--topic <text>", "use this topic instead of picking one")
  .action(async (o: { dryRun?: boolean; topic?: string }) => {
    const config = boot();
    if (!o.dryRun && config.providers.publisher.id === "dry-run") consoleLogger.info("publisher is dry-run in the config, so nothing will be uploaded.");
    const r = await runPipeline({ config, dryRun: !!o.dryRun, topic: o.topic });
    console.log(`\nVideo: ${r.videoPath}`);
  });

program
  .command("schedule")
  .description("run on the configured schedule until stopped (keep this process alive, e.g. with systemd or pm2)")
  .option("--dry-run", "render only; never upload")
  .action(async (o: { dryRun?: boolean }) => {
    const config = boot();
    const h = startScheduler(config, () => runPipeline({ config, dryRun: !!o.dryRun }), consoleLogger);
    console.log(`Scheduler started (${config.schedule.timezone}): ${h.expressions.join(" | ")}${o.dryRun ? " [dry-run]" : ""}\nPress Ctrl+C to stop.`);
    const stop = () => {
      h.stop();
      process.exit(0);
    };
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
  });

program
  .command("doctor")
  .description("check ffmpeg, optional tools, API keys and config")
  .action(async () => {
    loadDotEnv(resolve(".env"));
    let config;
    try {
      config = loadConfig(findConfig(program.opts().config));
    } catch (e) {
      console.log(`config: ${(e as Error).message}`);
    }
    const checks = await runDoctor(config);
    const icon = { ok: "ok  ", warn: "warn", fail: "FAIL" } as const;
    for (const c of checks) console.log(`[${icon[c.status]}] ${c.name}${c.detail ? `: ${c.detail}` : ""}`);
    if (checks.some((c) => c.status === "fail")) process.exitCode = 1;
  });

program
  .command("providers")
  .description("list built-in providers per stage")
  .action(() => {
    const regs = createRegistries();
    for (const [stage, reg] of Object.entries(regs)) {
      console.log(`${stage}:`);
      for (const r of reg.list()) console.log(`  ${r.id.padEnd(11)} ${r.description}`);
    }
  });

program
  .command("history")
  .description("show recent runs from the state file")
  .action(() => {
    const config = boot();
    const h = new StateStore(resolve(config.outputDir)).load().history.slice(-15);
    if (!h.length) console.log("No runs yet.");
    for (const e of h) console.log(`${e.at}  ${e.dryRun ? "dry-run" : e.published ? "published" : "not-published"}  ${e.title}`);
  });

program
  .command("cron")
  .description("print the cron expressions for the configured schedule")
  .action(() => console.log(scheduleToCron(boot().schedule).join("\n")));

const auth = program.command("auth").description("authorize a publisher");
auth
  .command("youtube")
  .description("OAuth loopback flow with your own Google Cloud client; stores a token in your config dir")
  .action(async () => {
    loadDotEnv(resolve(".env"));
    const p = await authorizeYoutube();
    console.log(`Saved token: ${p}`);
  });

program.parseAsync().catch((e: unknown) => {
  if (e instanceof ConfigError) console.error(e.message);
  else console.error(`error: ${(e as Error).message}`);
  process.exit(1);
});
