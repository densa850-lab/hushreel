import { writeFileSync } from "node:fs";
import type { Ctx, VisualProvider, VisualResult } from "../../types.js";
import { hashString, rng } from "../../util.js";
import { encodePng } from "./png.js";

type RGB = [number, number, number];

function hsl(h: number, s: number, l: number): RGB {
  h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

/**
 * Offline procedural art: a deep gradient, soft nebula glows, a shaded orb and a starfield.
 * Deterministic for a given seed. Needs no network, no keys, no fonts; captions carry the text.
 */
export function renderCard(width: number, height: number, seed: number, baseHue: number): Uint8Array {
  const rand = rng(seed);
  const out = new Uint8Array(width * height * 3);
  const top = hsl(baseHue, 0.55, 0.06 + rand() * 0.03);
  const bottom = hsl(baseHue + 40 + rand() * 40, 0.6, 0.14 + rand() * 0.05);
  const blobs = Array.from({ length: 3 }, (_, i) => ({
    x: rand() * width,
    y: rand() * height,
    r: width * (0.5 + rand() * 0.6),
    col: hsl(baseHue + 30 * (i + 1) + rand() * 40, 0.75, 0.38),
    k: 0.35 + rand() * 0.25,
  }));
  const orb = { x: width * (0.3 + rand() * 0.4), y: height * (0.3 + rand() * 0.25), r: width * (0.2 + rand() * 0.12), col: hsl(baseHue + 15, 0.7, 0.55) };
  const lx = -0.6, ly = -0.7; // light direction on the orb

  for (let y = 0; y < height; y++) {
    const ty = y / (height - 1);
    for (let x = 0; x < width; x++) {
      let r = top[0] + (bottom[0] - top[0]) * ty;
      let g = top[1] + (bottom[1] - top[1]) * ty;
      let b = top[2] + (bottom[2] - top[2]) * ty;
      for (const bl of blobs) {
        const dx = x - bl.x, dy = y - bl.y;
        const f = Math.exp(-(dx * dx + dy * dy) / (2 * (bl.r * 0.5) ** 2)) * bl.k;
        r += bl.col[0] * f; g += bl.col[1] * f; b += bl.col[2] * f;
      }
      const ox = (x - orb.x) / orb.r, oy = (y - orb.y) / orb.r;
      const d2 = ox * ox + oy * oy;
      if (d2 < 1) {
        const nz = Math.sqrt(1 - d2);
        const lit = Math.max(0, ox * lx + oy * ly + nz * 0.55) + 0.12;
        const edge = 1 - Math.min(1, (Math.sqrt(d2) - 0.97) / 0.03);
        const a = d2 > 0.94 ? Math.max(0, Math.min(1, edge)) : 1;
        r = r * (1 - a) + orb.col[0] * lit * a;
        g = g * (1 - a) + orb.col[1] * lit * a;
        b = b * (1 - a) + orb.col[2] * lit * a;
      } else if (d2 < 1.5) {
        const glow = Math.exp(-(Math.sqrt(d2) - 1) * 7) * 0.5; // atmosphere halo
        r += orb.col[0] * glow; g += orb.col[1] * glow; b += orb.col[2] * glow;
      }
      // vignette
      const vx = x / width - 0.5, vy = y / height - 0.5;
      const v = 1 - Math.min(0.6, (vx * vx + vy * vy) * 1.3);
      const i = (y * width + x) * 3;
      out[i] = Math.max(0, Math.min(255, r * v));
      out[i + 1] = Math.max(0, Math.min(255, g * v));
      out[i + 2] = Math.max(0, Math.min(255, b * v));
    }
  }
  // stars
  const stars = Math.round((width * height) / 9000);
  for (let s = 0; s < stars; s++) {
    const sx = Math.floor(rand() * width), sy = Math.floor(rand() * height);
    const br = 120 + rand() * 135;
    const rad = rand() < 0.08 ? 3 : rand() < 0.3 ? 2 : 1;
    for (let dy = -rad; dy <= rad; dy++)
      for (let dx = -rad; dx <= rad; dx++) {
        const px = sx + dx, py = sy + dy;
        if (px < 0 || py < 0 || px >= width || py >= height) continue;
        if (((px - orb.x) / orb.r) ** 2 + ((py - orb.y) / orb.r) ** 2 < 1) continue; // keep stars off the orb
        const f = Math.exp(-(dx * dx + dy * dy) / (rad * rad * 0.8));
        const i = (py * width + px) * 3;
        for (let c = 0; c < 3; c++) out[i + c] = Math.min(255, out[i + c]! + br * f);
      }
  }
  return out;
}

export class CardsVisuals implements VisualProvider {
  constructor(private o: Record<string, unknown>, private ctx: Ctx) {}
  async generate({ outBase, seed, width, height, index }: { outBase: string; seed: number; width: number; height: number; index: number }): Promise<VisualResult> {
    const baseHue = Number(this.o.hue ?? hashString(this.ctx.config.niche) % 360);
    const rgb = renderCard(width, height, seed + index * 7919, baseHue + index * 17);
    const path = `${outBase}.png`;
    writeFileSync(path, encodePng(rgb, width, height));
    return { path };
  }
}
