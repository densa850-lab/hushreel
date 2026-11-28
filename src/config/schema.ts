import { z } from "zod";

/** A provider can be written as "id" or { id, options }. */
const providerRef = (def: string) =>
  z
    .union([z.string(), z.object({ id: z.string(), options: z.record(z.string(), z.unknown()).default({}) })])
    .default(def)
    .transform((v) => (typeof v === "string" ? { id: v, options: {} as Record<string, unknown> } : v));

const hhmm = z.string().regex(/^([01]?\d|2[0-3]):[0-5]\d$/, "use 24h HH:MM");

export const scheduleSchema = z
  .object({
    /** daily = once a day, twice-daily = two runs a day, cron = custom expression(s). */
    frequency: z.enum(["daily", "twice-daily", "cron"]).default("daily"),
    /** Local times for daily/twice-daily. Defaults: 09:00, and 18:00 for twice-daily. */
    times: z.array(hhmm).optional(),
    /** Used when frequency is "cron". Standard 5-field cron expressions. */
    cron: z.array(z.string()).optional(),
    timezone: z.string().default("UTC"),
  })
  .superRefine((s, ctx) => {
    if (s.frequency === "cron" && (!s.cron || s.cron.length === 0)) {
      ctx.addIssue({ code: "custom", path: ["cron"], message: 'frequency "cron" needs at least one cron expression' });
    }
    if (s.frequency === "daily" && s.times && s.times.length !== 1) {
      ctx.addIssue({ code: "custom", path: ["times"], message: 'frequency "daily" takes exactly one time' });
    }
    if (s.frequency === "twice-daily" && s.times && s.times.length !== 2) {
      ctx.addIssue({ code: "custom", path: ["times"], message: 'frequency "twice-daily" takes exactly two times' });
    }
  });

export const youtubeSchema = z.object({
  /** Uploads from unaudited API projects are forced private by YouTube. Default stays private. */
  privacyStatus: z.enum(["private", "unlisted", "public"]).default("private"),
  /** status.selfDeclaredMadeForKids */
  madeForKids: z.boolean().default(false),
  /** status.containsSyntheticMedia: AI / altered content disclosure. Keep true for AI-generated videos. */
  containsSyntheticMedia: z.boolean().default(true),
  categoryId: z.string().default("27"),
  tags: z.array(z.string()).default([]),
  /** Add #Shorts to the description so the video is recognised as a Short. */
  addShortsTag: z.boolean().default(true),
  defaultLanguage: z.string().optional(),
  notifySubscribers: z.boolean().default(false),
});

export const configSchema = z.object({
  /** What the channel is about, e.g. "space facts". */
  niche: z.string().min(2),
  /** BCP-47-ish language code used for scripts and voices, e.g. "en", "hi", "es". */
  language: z.string().default("en"),
  /** Visual art style appended to every image prompt. */
  artStyle: z.string().default("cinematic digital illustration, rich colour, dramatic lighting, vertical composition"),
  voice: z
    .object({
      /** Voice name/id for the TTS provider (e.g. en-US-AriaNeural for edge-tts). */
      name: z.string().optional(),
      /** Speaking rate for providers that support it, e.g. "+10%". */
      rate: z.string().default("+0%"),
    })
    .default({ rate: "+0%" }),
  video: z
    .object({
      targetSeconds: z.number().min(10).max(170).default(35),
      width: z.number().int().default(1080),
      height: z.number().int().default(1920),
      fps: z.number().int().default(30),
      /** Synthesized, copyright-free background tone under the voice. */
      ambientBed: z.boolean().default(true),
      captionFont: z.string().default("DejaVu Sans"),
    })
    .default({ targetSeconds: 35, width: 1080, height: 1920, fps: 30, ambientBed: true, captionFont: "DejaVu Sans" }),
  schedule: scheduleSchema.default({ frequency: "daily", timezone: "UTC" }),
  providers: z
    .object({
      topic: providerRef("builtin"),
      script: providerRef("template"),
      tts: providerRef("auto"),
      visuals: providerRef("cards"),
      captions: providerRef("estimate"),
      publisher: providerRef("dry-run"),
    })
    .default({
      topic: { id: "builtin", options: {} },
      script: { id: "template", options: {} },
      tts: { id: "auto", options: {} },
      visuals: { id: "cards", options: {} },
      captions: { id: "estimate", options: {} },
      publisher: { id: "dry-run", options: {} },
    }),
  youtube: youtubeSchema.default({
    privacyStatus: "private",
    madeForKids: false,
    containsSyntheticMedia: true,
    categoryId: "27",
    tags: [],
    addShortsTag: true,
    notifySubscribers: false,
  }),
  outputDir: z.string().default("./output"),
});

export type Config = z.infer<typeof configSchema>;
export type ConfigInput = z.input<typeof configSchema>;
export type ProviderRef = Config["providers"]["topic"];
