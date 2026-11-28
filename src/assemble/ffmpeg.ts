import { basename, dirname, resolve } from "node:path";
import { exec, probeDuration } from "../util.js";

export interface AssembleScene {
  image: string;
  /** Voice audio for this scene (any format ffmpeg reads). */
  audio: string;
  /** Total time the scene stays on screen (voice length plus a small tail). */
  durationSec: number;
}

export interface AssembleInput {
  scenes: AssembleScene[];
  /** ASS caption file. Burned into the video when present. */
  assPath?: string;
  outPath: string;
  width: number;
  height: number;
  fps: number;
  /** Add a quiet synthesized drone under the voice. */
  ambientBed: boolean;
  /** libx264 preset. Use "ultrafast" for quick tests. */
  preset?: string;
}

/** Ken Burns variants. Cycled per scene so consecutive scenes move differently. */
export function zoompanExpr(variant: number, frames: number, amount = 0.14): { z: string; x: string; y: string } {
  const p = `(on/${Math.max(1, frames - 1)})`;
  const cy = "ih/2-(ih/zoom/2)";
  switch (variant % 4) {
    case 0: // slow push in
      return { z: `1+${amount}*${p}`, x: "iw/2-(iw/zoom/2)", y: cy };
    case 1: // pull out
      return { z: `1+${amount}*(1-${p})`, x: "iw/2-(iw/zoom/2)", y: cy };
    case 2: // pan left to right with light zoom
      return { z: `1+${amount * 0.8}`, x: `(iw-iw/zoom)*${p}`, y: cy };
    default: // pan right to left
      return { z: `1+${amount * 0.8}`, x: `(iw-iw/zoom)*(1-${p})`, y: cy };
  }
}

export function totalDuration(scenes: AssembleScene[]): number {
  return scenes.reduce((a, s) => a + s.durationSec, 0);
}

export function buildFilterGraph(inp: AssembleInput): { filter: string; videoLabel: string; audioLabel: string } {
  const { scenes, width: W, height: H, fps } = inp;
  const up = 1.5; // upscale before zoompan to avoid visible stepping
  const parts: string[] = [];
  const n = scenes.length;
  scenes.forEach((s, i) => {
    const frames = Math.max(2, Math.round(s.durationSec * fps));
    const zp = zoompanExpr(i, frames);
    const uw = Math.round((W * up) / 2) * 2;
    const uh = Math.round((H * up) / 2) * 2;
    parts.push(
      `[${i}:v]scale=${uw}:${uh}:force_original_aspect_ratio=increase,crop=${uw}:${uh},setsar=1,` +
        `zoompan=z='${zp.z}':x='${zp.x}':y='${zp.y}':d=${frames}:s=${W}x${H}:fps=${fps},format=yuv420p[v${i}]`,
    );
    parts.push(`[${n + i}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur=${s.durationSec.toFixed(3)},atrim=0:${s.durationSec.toFixed(3)},asetpts=PTS-STARTPTS[a${i}]`);
  });
  const vin = scenes.map((_, i) => `[v${i}]`).join("");
  const ain = scenes.map((_, i) => `[a${i}]`).join("");
  const total = totalDuration(scenes);
  let vlabel = "vcat";
  parts.push(`${vin}concat=n=${n}:v=1:a=0[vcat]`);
  parts.push(`[vcat]fade=t=in:st=0:d=0.3,fade=t=out:st=${Math.max(0, total - 0.4).toFixed(3)}:d=0.4[vfade]`);
  vlabel = "vfade";
  if (inp.assPath) {
    // Relative file name: ffmpeg runs with cwd set to the caption file's directory (avoids path escaping issues).
    parts.push(`[${vlabel}]ass=${basename(inp.assPath)}[vout]`);
    vlabel = "vout";
  }
  parts.push(`${ain}concat=n=${n}:v=0:a=1[voice]`);
  let alabel = "voice";
  if (inp.ambientBed) {
    const bedIdx = 2 * n;
    parts.push(`[${bedIdx}:a]aformat=sample_fmts=fltp:channel_layouts=stereo,lowpass=f=600[bed]`);
    parts.push(`[voice][bed]amix=inputs=2:duration=first:normalize=0,afade=t=out:st=${Math.max(0, total - 0.6).toFixed(3)}:d=0.6[aout]`);
    alabel = "aout";
  }
  return { filter: parts.join(";"), videoLabel: vlabel, audioLabel: alabel };
}

/** A quiet, slowly breathing chord synthesized from sine waves. Copyright-free by construction. */
export function bedExpression(): string {
  return "0.035*sin(2*PI*110*t)+0.022*sin(2*PI*164.81*t)+0.014*sin(2*PI*220.5*t)*(0.65+0.35*sin(2*PI*0.08*t))";
}

export async function assemble(inp: AssembleInput): Promise<{ durationSec: number }> {
  if (inp.scenes.length === 0) throw new Error("assemble: no scenes");
  const total = totalDuration(inp.scenes);
  const g = buildFilterGraph(inp);
  const args: string[] = ["-y", "-v", "error"];
  for (const s of inp.scenes) args.push("-i", resolve(s.image));
  for (const s of inp.scenes) args.push("-i", resolve(s.audio));
  if (inp.ambientBed) args.push("-f", "lavfi", "-i", `aevalsrc=${bedExpression()}:s=44100:d=${total.toFixed(3)}`);
  args.push(
    "-filter_complex", g.filter,
    "-map", `[${g.videoLabel}]`, "-map", `[${g.audioLabel}]`,
    "-t", total.toFixed(3),
    "-r", String(inp.fps),
    "-c:v", "libx264", "-preset", inp.preset ?? "medium", "-crf", "20", "-profile:v", "high", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "160k", "-ar", "44100",
    "-movflags", "+faststart",
    resolve(inp.outPath),
  );
  const cwd = inp.assPath ? dirname(resolve(inp.assPath)) : undefined;
  const r = await exec("ffmpeg", args, { cwd, timeoutMs: 20 * 60_000 });
  if (r.code !== 0) throw new Error(`ffmpeg failed (exit ${r.code}):\n${r.stderr.slice(-1500)}`);
  return { durationSec: await probeDuration(inp.outPath) };
}

export interface VideoFacts {
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  videoCodec: string;
  audioCodec: string;
  pixFmt: string;
}

export async function probeVideo(path: string): Promise<VideoFacts> {
  const r = await exec("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", path]);
  if (r.code !== 0) throw new Error(`ffprobe failed: ${r.stderr}`);
  const j = JSON.parse(r.stdout) as { streams: Record<string, string>[]; format: { duration: string } };
  const v = j.streams.find((s) => s.codec_type === "video");
  const a = j.streams.find((s) => s.codec_type === "audio");
  if (!v) throw new Error("no video stream");
  const [num, den] = String(v.avg_frame_rate).split("/").map(Number);
  return {
    width: Number(v.width),
    height: Number(v.height),
    fps: den ? num! / den : Number(num),
    durationSec: parseFloat(j.format.duration),
    videoCodec: String(v.codec_name),
    audioCodec: a ? String(a.codec_name) : "none",
    pixFmt: String(v.pix_fmt),
  };
}

export async function extractFrame(video: string, atSec: number, outPng: string): Promise<void> {
  const r = await exec("ffmpeg", ["-y", "-v", "error", "-ss", atSec.toFixed(2), "-i", video, "-frames:v", "1", outPng]);
  if (r.code !== 0) throw new Error(`frame extraction failed: ${r.stderr}`);
}
