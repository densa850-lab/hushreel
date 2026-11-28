# hushreel

A config-driven **faceless short-video autopilot**. Pick a niche, an art style and a voice; hushreel writes a script, speaks it, makes the visuals, burns in captions, assembles a 1080x1920 Short with ffmpeg and, if you choose, uploads it to YouTube through the official API on a schedule.

It is a Node/TypeScript CLI and library. Every stage is a pluggable provider, you bring your own keys, and everything has a free or local option. With zero setup it renders a complete demo video offline.

> **Status: v0.1.** YouTube publishing works through the official API (your own OAuth). Instagram and TikTok are documented stubs. See [Known gaps](#known-gaps).

## Disclaimer: read this first

hushreel is a tool. **You** are responsible for what you make and publish with it.

- **Follow each platform's rules.** That includes YouTube's, Instagram's and TikTok's terms, community guidelines and API policies, in particular their **spam, deceptive-practices and repetitive/mass-produced content** policies. Automated, low-effort or near-duplicate videos can get a channel demonetised or removed. Add real value, vary your content and review what you publish.
- **Label AI content.** Platforms require you to disclose realistic AI-generated or synthetic media. The YouTube publisher sends `status.containsSyntheticMedia` (default `true`) and `selfDeclaredMadeForKids` (default `false`) from your config; set them truthfully, and use any platform-specific labels too. Laws on AI labelling vary by country.
- **Use only content you have the rights to.** Do not generate or upload other people's copyrighted material, music, characters, logos, voices or likenesses without permission. Check the licence of every model, voice, image source and font you plug in. Stock providers like Pexels have their own licence terms.
- **Facts.** LLMs make mistakes. Fact-check scripts, especially on health, finance, news and safety topics.
- **No warranty.** The authors and contributors are not responsible for misuse, account actions taken by platforms, costs on your API accounts, or any damage. See the MIT licence.
- hushreel does not scrape, automate browser logins or bypass platform controls, and will not accept contributions that do.

## Quickstart (about 2 minutes, no keys)

Requirements: Node 20+, ffmpeg (with libx264, libass, zoompan; any recent build has them).

```bash
git clone https://github.com/densa850-lab/hushreel.git && cd hushreel
npm install && npm run build
node dist/cli.js doctor                 # checks ffmpeg, optional tools, keys
mkdir my-channel && cd my-channel
node ../dist/cli.js init                # writes hushreel.config.yaml and .env.example
node ../dist/cli.js run --dry-run       # renders output/runs/<date>-<topic>/video.mp4
```

Or, after install from npm:

```bash
npx hushreel init my-channel && cd my-channel
npx hushreel doctor
npx hushreel run --dry-run
```

Out of the box this uses only offline pieces: bundled demo topics and scripts about space, procedurally generated art, and a silent voice track. For a real voice, install the free `edge-tts` (`pip install edge-tts`); hushreel picks it up automatically:

```bash
pip install edge-tts
node ../dist/cli.js run --dry-run       # now with speech
```

`--dry-run` always writes the MP4 locally plus a `*.publish-preview.json` showing what would be uploaded. It never constructs a real publisher and never uploads.


## Sample dry-run frame

A 35-second vertical dry-run (topic: "On Venus, a Day Is Longer Than a Year") with an offline procedural background, a spoken track and word-highlighted captions. This is one frame from that local render; the MP4 is not shipped in the repository.

![A vertical sample frame from a hushreel dry-run about Venus](docs/demo-frame.jpg)

## How it works

```
topic -> script -> voice (per scene) -> visuals (per scene) -> captions -> ffmpeg -> publish
```

Each run creates `output/runs/<timestamp>-<topic>/` with `script.json`, `audio/`, `images/`, `captions.srt`, `captions.ass`, `video.mp4`, `meta.json` and (dry-run) `video.publish-preview.json`. `output/state.json` records history so topics are not repeated (dry runs do not consume topics).

The video: 1080x1920, 30 fps, H.264 (High) + AAC, Ken Burns motion that varies per scene, word-by-word highlighted captions burned in, an optional quiet synthesized drone under the voice, and a short fade in/out.

## Providers

Run `hushreel providers` to list them. Set in `providers:` in the config, either `name` or `{ id, options }`.

| Stage | id | Needs | Notes |
|---|---|---|---|
| topic | `builtin` | nothing | demo bank (space facts), then numbered placeholders |
| topic | `list` | `options.topics` | your own list, used in order, never repeated |
| topic | `llm` | a script provider that can suggest topics | fresh ideas that avoid your history |
| script | `template` | nothing | offline; real content only for the bundled demo topics |
| script | `openai` | `OPENAI_API_KEY` | options: `model`, `baseUrl` (any OpenAI-compatible server), `apiKeyEnv` |
| script | `gemini` | `GEMINI_API_KEY` | options: `model` |
| script | `ollama` | local Ollama | options: `model`, `host` / `OLLAMA_HOST` |
| tts | `auto` | nothing | tries edge-tts, piper, espeak-ng, then silence |
| tts | `edge-tts` | `pip install edge-tts` | free, no key. Uses Microsoft's unofficial read-aloud service: check its terms for your use |
| tts | `elevenlabs` | `ELEVENLABS_API_KEY` | set `voice.name` to a voice id |
| tts | `piper` | piper binary + `.onnx` voice | fully local; set `voice.name` to the model path |
| tts | `espeak-ng` | espeak-ng installed | offline, robotic |
| tts | `silent` | nothing | silence sized to the script |
| visuals | `cards` | nothing | procedural gradient/nebula/orb art, deterministic per topic |
| visuals | `a1111` | AUTOMATIC1111/Forge with `--api` | `A1111_URL`; options: `steps`, `genScale`, `negativePrompt` |
| visuals | `comfyui` | ComfyUI | `COMFYUI_URL`; `options.checkpoint` required |
| visuals | `pexels` | `PEXELS_API_KEY` | free stock photos; credits recorded in `meta.json` |
| visuals | `image-url` | `options.urlTemplate` | any image API: `https://host/img?prompt={prompt}&seed={seed}&w={width}&h={height}` |
| captions | `estimate` | nothing | timing spread across the audio length |
| captions | `whisper` | `whisper` CLI | real word timestamps, falls back to estimate |
| publisher | `dry-run` | nothing | writes a payload preview |
| publisher | `youtube` | your own OAuth client | official Data API v3 `videos.insert` |
| publisher | `instagram`, `tiktok` | | stubs that throw `NotImplementedError` with links to the official APIs |

If a visuals provider fails for a scene, hushreel logs a warning and uses an offline card for that scene instead of failing the whole run.

### Writing your own provider

```ts
import { createRegistries, runPipeline, parseConfig } from "hushreel";

const regs = createRegistries();
regs.tts.register("my-tts", "my local engine", (options, ctx) => ({
  async synthesize(text, outBase) { /* write outBase.wav, return { path, durationSec } */ },
}));
await runPipeline({ config: parseConfig({ niche: "history", providers: { tts: "my-tts" } }), dryRun: true, registries: regs });
```

## Config reference

`hushreel.config.yaml` (or `.json`), validated with zod. Only `niche` is required.

| Key | Default | Meaning |
|---|---|---|
| `niche` | required | what the channel is about |
| `language` | `en` | narration language code |
| `artStyle` | cinematic illustration... | appended to every image prompt |
| `voice.name` | by language | voice name/id/model path, provider specific |
| `voice.rate` | `+0%` | speaking rate (edge-tts format) |
| `video.targetSeconds` | `35` | length hint passed to the script provider |
| `video.width/height/fps` | `1080/1920/30` | output size |
| `video.ambientBed` | `true` | quiet synthesized drone under the voice |
| `video.captionFont` | `DejaVu Sans` | font family for burned captions (must be installed) |
| `schedule.frequency` | `daily` | `daily`, `twice-daily` or `cron` |
| `schedule.times` | `09:00` (and `18:00`) | local `HH:MM` times |
| `schedule.cron` | | list of 5-field cron expressions when `frequency: cron` |
| `schedule.timezone` | `UTC` | IANA zone, e.g. `Asia/Kolkata` |
| `providers.*` | see above | `topic`, `script`, `tts`, `visuals`, `captions`, `publisher` |
| `youtube.privacyStatus` | `private` | `private`, `unlisted`, `public` |
| `youtube.madeForKids` | `false` | `selfDeclaredMadeForKids` |
| `youtube.containsSyntheticMedia` | `true` | AI/synthetic content disclosure |
| `youtube.categoryId` | `27` | YouTube category (27 = Education) |
| `youtube.tags`, `addShortsTag`, `defaultLanguage`, `notifySubscribers` | | upload metadata |
| `outputDir` | `./output` | where runs and `state.json` go |

Secrets live in environment variables or a `.env` file (see `.env.example`), never in the config.

## Commands

| Command | What it does |
|---|---|
| `hushreel init [dir]` | write a starter config and `.env.example` |
| `hushreel run [--dry-run] [--topic "..."]` | make one video; without `--dry-run` it publishes with the configured publisher |
| `hushreel schedule [--dry-run]` | long-running scheduler (node-cron) using `schedule` from the config |
| `hushreel doctor` | check ffmpeg, optional tools, keys, config |
| `hushreel auth youtube` | OAuth loopback flow, saves a token in your config dir |
| `hushreel providers`, `history`, `cron` | list providers, recent runs, cron expressions |

Keep `schedule` alive with systemd, pm2, Docker or a cron `run` entry. A real (non-dry) run publishes, so start with `privacyStatus: private`.

## YouTube setup (official API, your own account)

1. In your own Google Cloud project, enable **YouTube Data API v3** and create an OAuth client of type **Desktop app**.
2. Put `YOUTUBE_CLIENT_ID` and `YOUTUBE_CLIENT_SECRET` in `.env` (or `YOUTUBE_CLIENT_SECRET_FILE`).
3. Set `providers.publisher: youtube` and run `hushreel auth youtube`. It prints a URL; you open it yourself, sign in as the channel owner and approve the **upload-only** scope. The token is stored in `~/.config/hushreel/youtube-token.json` (mode 600; override with `HUSHREEL_CONFIG_DIR`), outside the repo.
4. `hushreel run`. Uploads go through `videos.insert` ([docs](https://developers.google.com/youtube/v3/docs/videos/insert)).

Things to know: `videos.insert` costs quota units ([quota costs](https://developers.google.com/youtube/v3/determine_quota_cost)), and videos uploaded by API projects that have not passed Google's API compliance audit are restricted to private. Check Google's current rules before planning public uploads. hushreel never creates accounts, bypasses these limits or logs in for you.

## Known gaps

- Instagram and TikTok publishers are stubs (official APIs need app review and hosted video URLs).
- Visuals are still images with Ken Burns motion; no stock video clips or AI video generation.
- Caption timing is estimated unless you use whisper; whisper support is best effort.
- Template script/topic bank is only populated for the space-facts demo.
- No thumbnails, no analytics, no multi-channel config yet.

## Development

```bash
npm run typecheck && npm test && npm run build
```

See [CONTRIBUTING.md](CONTRIBUTING.md). Licensed under the [MIT licence](LICENSE).
