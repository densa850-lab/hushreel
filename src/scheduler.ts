import cron from "node-cron";
import type { Config } from "./config/schema.js";
import type { Logger } from "./types.js";

/** Convert the schedule config into cron expressions (5 fields). */
export function scheduleToCron(s: Config["schedule"]): string[] {
  if (s.frequency === "cron") return s.cron ?? [];
  const times = s.times ?? (s.frequency === "daily" ? ["09:00"] : ["09:00", "18:00"]);
  return times.map((t) => {
    const [h, m] = t.split(":").map(Number);
    return `${m} ${h} * * *`;
  });
}

export interface SchedulerHandle {
  expressions: string[];
  stop(): void;
}

/** Runs `job` on every cron tick. Skips a tick if the previous run is still going. */
export function startScheduler(config: Config, job: () => Promise<unknown>, log: Logger): SchedulerHandle {
  const expressions = scheduleToCron(config.schedule);
  if (expressions.length === 0) throw new Error("schedule produced no cron expressions");
  for (const e of expressions) if (!cron.validate(e)) throw new Error(`invalid cron expression: "${e}"`);
  let running = false;
  const tasks = expressions.map((expr) =>
    cron.schedule(
      expr,
      async () => {
        if (running) {
          log.warn("previous run still in progress; skipping this tick");
          return;
        }
        running = true;
        try {
          await job();
        } catch (e) {
          log.warn(`scheduled run failed: ${(e as Error).message}`);
        } finally {
          running = false;
        }
      },
      { timezone: config.schedule.timezone },
    ),
  );
  return { expressions, stop: () => tasks.forEach((t) => t.stop()) };
}
