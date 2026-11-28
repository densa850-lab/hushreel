import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi, afterEach } from "vitest";
import { parseConfig } from "../src/config/load.js";
import { DryRunPublisher } from "../src/publishers/dry-run.js";
import { InstagramPublisher, NotImplementedError, TiktokPublisher } from "../src/publishers/stubs.js";
import { buildYoutubeRequest } from "../src/publishers/youtube-request.js";
import { buildAuthUrl, configDir, tokenPath, saveToken, loadToken, readClientCreds } from "../src/publishers/youtube-auth.js";
import { YoutubePublisher } from "../src/publishers/youtube.js";
import { createRegistries } from "../src/providers/index.js";
import { makeCtx, tmp } from "./helpers.js";

const script = { title: "T".repeat(120), description: "About Venus", tags: ["space", "space", "venus"], scenes: [{ narration: "hi there", visualPrompt: "x", keywords: [] }] };

afterEach(() => vi.unstubAllGlobals());

describe("YouTube request", () => {
  it("sets the disclosure and kids flags from config, private by default", () => {
    const r = buildYoutubeRequest(script, parseConfig({ niche: "space facts" }));
    expect(r.requestBody.status).toEqual({ privacyStatus: "private", selfDeclaredMadeForKids: false, containsSyntheticMedia: true });
    expect(r.part).toEqual(["snippet", "status"]);
    expect(r.requestBody.snippet.title.length).toBeLessThanOrEqual(100);
    expect(r.requestBody.snippet.description).toContain("#Shorts");
    expect(r.requestBody.snippet.tags).toEqual(["space", "venus"]);
  });
  it("honours overrides", () => {
    const r = buildYoutubeRequest(script, parseConfig({ niche: "space facts", youtube: { privacyStatus: "unlisted", madeForKids: true, containsSyntheticMedia: false, addShortsTag: false, tags: ["extra"] } }));
    expect(r.requestBody.status).toEqual({ privacyStatus: "unlisted", selfDeclaredMadeForKids: true, containsSyntheticMedia: false });
    expect(r.requestBody.snippet.description).not.toContain("#Shorts");
    expect(r.requestBody.snippet.tags).toContain("extra");
  });
});

describe("publishers never touch the network in dry-run", () => {
  it("dry-run publisher writes a preview and makes zero fetch calls", async () => {
    const fetchSpy = vi.fn(() => {
      throw new Error("network!");
    });
    vi.stubGlobal("fetch", fetchSpy);
    const ctx = makeCtx({}, {}, fetchSpy as never);
    const dir = tmp();
    const video = join(dir, "video.mp4");
    writeFileSync(video, "fake");
    const res = await new DryRunPublisher(ctx).publish({ videoPath: video, script, topic: "t" });
    expect(res.published).toBe(false);
    const preview = JSON.parse(readFileSync(join(dir, "video.publish-preview.json"), "utf8"));
    expect(preview.youtube.requestBody.status.containsSyntheticMedia).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("youtube publisher refuses to run without a token (no request made)", async () => {
    const ctx = makeCtx({}, { HUSHREEL_CONFIG_DIR: tmp() });
    await expect(new YoutubePublisher(ctx).publish({ videoPath: "/nope.mp4", script, topic: "t" })).rejects.toThrow(/hushreel auth youtube/);
  });

  it("instagram and tiktok stubs throw NotImplemented with official doc links", async () => {
    await expect(new InstagramPublisher().publish({ videoPath: "x", script, topic: "t" })).rejects.toThrow(NotImplementedError);
    await expect(new InstagramPublisher().publish({ videoPath: "x", script, topic: "t" })).rejects.toThrow(/developers\.facebook\.com/);
    await expect(new TiktokPublisher().publish({ videoPath: "x", script, topic: "t" })).rejects.toThrow(/developers\.tiktok\.com/);
  });

  it("the pipeline swaps in the dry-run publisher even if config says youtube", async () => {
    const { runPipeline } = await import("../src/pipeline.js");
    const regs = createRegistries();
    const created: string[] = [];
    // Replace the youtube publisher factory with a tripwire.
    const tripwire = new (await import("../src/registry.js")).Registry<any>("publisher");
    tripwire.register("dry-run", "", (_o, ctx) => (created.push("dry-run"), new DryRunPublisher(ctx)));
    tripwire.register("youtube", "", () => {
      throw new Error("youtube publisher must not be created in a dry run");
    });
    regs.publisher = tripwire;
    const { hasFfmpeg } = await import("./helpers.js");
    if (!hasFfmpeg) return;
    const out = tmp();
    const r = await runPipeline({
      config: parseConfig({ niche: "space facts", providers: { tts: "silent", publisher: "youtube" }, video: { width: 180, height: 320, fps: 10, targetSeconds: 20 }, outputDir: out }),
      dryRun: true,
      registries: regs,
      fetch: (() => {
        throw new Error("network!");
      }) as never,
      log: { info() {}, warn() {}, debug() {} },
      preset: "ultrafast",
    });
    expect(created).toEqual(["dry-run"]);
    expect(r.publish.published).toBe(false);
  });
});

describe("YouTube OAuth helpers (no network)", () => {
  it("builds a PKCE consent URL with only the upload scope", async () => {
    const { url } = await buildAuthUrl({ clientId: "cid.apps.example", clientSecret: "x" }, "http://127.0.0.1:5555");
    const u = new URL(url);
    expect(u.host).toBe("accounts.google.com");
    expect(u.searchParams.get("scope")).toBe("https://www.googleapis.com/auth/youtube.upload");
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    expect(u.searchParams.get("redirect_uri")).toBe("http://127.0.0.1:5555");
    expect(u.searchParams.get("access_type")).toBe("offline");
  });

  it("stores the token in the config dir with owner-only permissions", () => {
    const env = { HUSHREEL_CONFIG_DIR: tmp() };
    expect(configDir(env)).toBe(env.HUSHREEL_CONFIG_DIR);
    expect(loadToken(env)).toBeUndefined();
    saveToken({ refresh_token: "fake-refresh" }, env);
    expect(existsSync(tokenPath(env))).toBe(true);
    expect(loadToken(env)).toEqual({ refresh_token: "fake-refresh" });
    if (process.platform !== "win32") expect((statSync(tokenPath(env)).mode & 0o777)).toBe(0o600);
  });

  it("reads the client from env or a downloaded JSON, and explains when missing", () => {
    expect(readClientCreds({ YOUTUBE_CLIENT_ID: "a", YOUTUBE_CLIENT_SECRET: "b" })).toEqual({ clientId: "a", clientSecret: "b" });
    const f = join(tmp(), "client.json");
    writeFileSync(f, JSON.stringify({ installed: { client_id: "i", client_secret: "s" } }));
    expect(readClientCreds({ YOUTUBE_CLIENT_SECRET_FILE: f })).toEqual({ clientId: "i", clientSecret: "s" });
    expect(() => readClientCreds({})).toThrow(/Desktop-app OAuth client/);
  });
});
