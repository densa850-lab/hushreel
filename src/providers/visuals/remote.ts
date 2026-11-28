import { writeFileSync } from "node:fs";
import type { Ctx, VisualProvider, VisualResult } from "../../types.js";
import { fetchWithTimeout, requireEnv } from "../../util.js";

async function bytesOrThrow(res: Response, who: string): Promise<Buffer> {
  if (!res.ok) throw new Error(`${who} HTTP ${res.status}: ${(await res.text()).slice(0, 250)}`);
  return Buffer.from(await res.arrayBuffer());
}

const round8 = (n: number) => Math.max(64, Math.round(n / 8) * 8);

/** AUTOMATIC1111 / Forge web UI (start it with --api). Free and local. */
export class A1111Visuals implements VisualProvider {
  constructor(private o: Record<string, unknown>, private ctx: Ctx) {}
  async generate({ prompt, outBase, seed, width, height }: { prompt: string; outBase: string; seed: number; width: number; height: number }): Promise<VisualResult> {
    const base = String(this.o.url ?? this.ctx.env.A1111_URL ?? "http://127.0.0.1:7860").replace(/\/$/, "");
    // Generate at a size SD handles well, assembly scales it up.
    const scale = Number(this.o.genScale ?? 0.5);
    const res = await fetchWithTimeout(
      this.ctx.fetch,
      `${base}/sdapi/v1/txt2img`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          prompt,
          negative_prompt: String(this.o.negativePrompt ?? "text, watermark, logo, signature, face, lowres, blurry"),
          width: round8(width * scale),
          height: round8(height * scale),
          steps: Number(this.o.steps ?? 25),
          cfg_scale: Number(this.o.cfgScale ?? 7),
          seed,
          sampler_name: String(this.o.sampler ?? "Euler a"),
        }),
      },
      900_000,
    );
    const text = await res.text();
    if (!res.ok) throw new Error(`A1111 HTTP ${res.status}: ${text.slice(0, 250)}`);
    const img = (JSON.parse(text) as { images?: string[] }).images?.[0];
    if (!img) throw new Error("A1111 returned no image");
    const path = `${outBase}.png`;
    writeFileSync(path, Buffer.from(img, "base64"));
    return { path };
  }
}

/** ComfyUI HTTP API with a built-in minimal txt2img workflow (needs a checkpoint name). */
export class ComfyUiVisuals implements VisualProvider {
  constructor(private o: Record<string, unknown>, private ctx: Ctx) {}
  async generate({ prompt, outBase, seed, width, height }: { prompt: string; outBase: string; seed: number; width: number; height: number }): Promise<VisualResult> {
    const base = String(this.o.url ?? this.ctx.env.COMFYUI_URL ?? "http://127.0.0.1:8188").replace(/\/$/, "");
    const ckpt = String(this.o.checkpoint ?? "");
    if (!ckpt) throw new Error('comfyui needs options.checkpoint (a checkpoint file name in ComfyUI\'s models/checkpoints)');
    const scale = Number(this.o.genScale ?? 0.5);
    const wf = {
      "1": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: ckpt } },
      "2": { class_type: "CLIPTextEncode", inputs: { text: prompt, clip: ["1", 1] } },
      "3": { class_type: "CLIPTextEncode", inputs: { text: String(this.o.negativePrompt ?? "text, watermark, logo, face, lowres, blurry"), clip: ["1", 1] } },
      "4": { class_type: "EmptyLatentImage", inputs: { width: round8(width * scale), height: round8(height * scale), batch_size: 1 } },
      "5": { class_type: "KSampler", inputs: { model: ["1", 0], positive: ["2", 0], negative: ["3", 0], latent_image: ["4", 0], seed, steps: Number(this.o.steps ?? 25), cfg: Number(this.o.cfgScale ?? 7), sampler_name: "euler", scheduler: "normal", denoise: 1 } },
      "6": { class_type: "VAEDecode", inputs: { samples: ["5", 0], vae: ["1", 2] } },
      "7": { class_type: "SaveImage", inputs: { images: ["6", 0], filename_prefix: "hushreel" } },
    };
    const q = await fetchWithTimeout(this.ctx.fetch, `${base}/prompt`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt: wf }) });
    const qj = JSON.parse((await bytesOrThrow(q, "ComfyUI")).toString()) as { prompt_id?: string };
    if (!qj.prompt_id) throw new Error("ComfyUI did not return a prompt_id");
    const deadline = Date.now() + 15 * 60_000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1500));
      const h = await fetchWithTimeout(this.ctx.fetch, `${base}/history/${qj.prompt_id}`);
      const hj = JSON.parse((await bytesOrThrow(h, "ComfyUI")).toString()) as Record<string, { outputs?: Record<string, { images?: { filename: string; subfolder: string; type: string }[] }> }>;
      const entry = hj[qj.prompt_id];
      const im = entry && Object.values(entry.outputs ?? {}).flatMap((o) => o.images ?? [])[0];
      if (im) {
        const v = await fetchWithTimeout(this.ctx.fetch, `${base}/view?filename=${encodeURIComponent(im.filename)}&subfolder=${encodeURIComponent(im.subfolder)}&type=${im.type}`);
        const path = `${outBase}.png`;
        writeFileSync(path, await bytesOrThrow(v, "ComfyUI"));
        return { path };
      }
    }
    throw new Error("ComfyUI timed out waiting for the image");
  }
}

/** Pexels photo search (free API key). Credit the photographer in your description if you wish. */
export class PexelsVisuals implements VisualProvider {
  constructor(private o: Record<string, unknown>, private ctx: Ctx) {}
  async generate({ scene, outBase, index }: { scene: { keywords: string[]; visualPrompt: string }; outBase: string; index: number }): Promise<VisualResult> {
    const key = requireEnv(this.ctx.env, "PEXELS_API_KEY", "free key from pexels.com/api");
    const query = scene.keywords.slice(0, 3).join(" ") || scene.visualPrompt.split(" ").slice(0, 4).join(" ");
    const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&orientation=portrait&per_page=10`;
    const res = await fetchWithTimeout(this.ctx.fetch, url, { headers: { authorization: key } });
    const j = JSON.parse((await bytesOrThrow(res, "Pexels")).toString()) as { photos?: { src: { large2x?: string; large?: string; original: string }; photographer: string; url: string }[] };
    const photos = j.photos ?? [];
    if (photos.length === 0) throw new Error(`Pexels found no photos for "${query}"`);
    const p = photos[index % photos.length]!;
    const img = await fetchWithTimeout(this.ctx.fetch, p.src.large2x ?? p.src.large ?? p.src.original);
    const path = `${outBase}.jpg`;
    writeFileSync(path, await bytesOrThrow(img, "Pexels image"));
    return { path, credit: `Photo by ${p.photographer} on Pexels (${p.url})` };
  }
}

/**
 * Generic image API: GET a URL template that returns an image.
 * Placeholders: {prompt} {seed} {width} {height} {index}. Optional header from env var IMAGE_API_KEY.
 */
export class ImageUrlVisuals implements VisualProvider {
  constructor(private o: Record<string, unknown>, private ctx: Ctx) {}
  async generate({ prompt, outBase, seed, width, height, index }: { prompt: string; outBase: string; seed: number; width: number; height: number; index: number }): Promise<VisualResult> {
    const tpl = String(this.o.urlTemplate ?? "");
    if (!tpl) throw new Error("image-url needs options.urlTemplate, e.g. https://your.api/img?prompt={prompt}&seed={seed}&w={width}&h={height}");
    const url = tpl
      .replaceAll("{prompt}", encodeURIComponent(prompt))
      .replaceAll("{seed}", String(seed))
      .replaceAll("{width}", String(width))
      .replaceAll("{height}", String(height))
      .replaceAll("{index}", String(index));
    const headers: Record<string, string> = {};
    const key = this.ctx.env.IMAGE_API_KEY;
    if (key) headers[String(this.o.authHeader ?? "authorization")] = `${String(this.o.authPrefix ?? "Bearer ")}${key}`;
    const res = await fetchWithTimeout(this.ctx.fetch, url, { headers });
    const buf = await bytesOrThrow(res, "image API");
    const type = res.headers.get("content-type") ?? "";
    const ext = type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg";
    const path = `${outBase}.${ext}`;
    writeFileSync(path, buf);
    return { path };
  }
}
