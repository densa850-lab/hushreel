# hushreel: plan (v0.1)

Status: v0.1. Plan written 28 Nov 2026 (IST). Original project, inspired only by the general concept of a "faceless channel on autopilot". No code, text, UI or branding is copied from any existing product.

## Name candidates (checked 28 Nov 2026)

| Name | npm (`npm view`) | GitHub repo-name search | Verdict |
|---|---|---|---|
| **hushreel** (working name) | 404, free | 0 results | Clean. Recommended. |
| nullreel | 404, free | 0 results | Clean. Backup. |
| mutecast | 404, free | 1 tiny unrelated repo (`MuteCaster-Web`, 0 stars) | Usable, less distinctive. |

Rejected on the way: `autoreel` (taken on npm), `faceloom` (two small GitHub repos), `reelsmith`/`shortsmith` (free on npm but crowded namespace). Re-check right before any publish; availability can change.

## Architecture

A config-driven pipeline. Each stage is an interface plus a registry of providers, so users can add their own. Everything runs locally; the only network calls are to providers the user configures with their own keys.

```
topic -> script -> voice (per scene) -> visuals (per scene) -> captions -> ffmpeg assembly -> publisher
   \__ history/state file (no repeat topics)        scheduler (node-cron) calls the same run()
```

## Modules (src/)

- `config/` zod schema, YAML/JSON loader, defaults, shorthand providers
- `registry.ts` generic provider registry, `providers/index.ts` default registrations
- `providers/topics/` builtin (offline bank), list (from config), llm
- `providers/llm/` openai, gemini, ollama (clients), template (offline script bank)
- `providers/tts/` edge-tts, elevenlabs, piper, espeak-ng, silent, auto (fallback chain)
- `providers/visuals/` a1111, comfyui, pexels, image-url, cards (offline procedural art)
- `captions/` word timing, SRT, ASS (karaoke-style highlight), optional whisper
- `assemble/` ffmpeg 1080x1920, 30 fps, H.264/AAC, Ken Burns, burned captions, optional synthesized ambient bed
- `publishers/` dry-run, youtube (official API, own OAuth), instagram + tiktok (documented stubs)
- `scheduler.ts`, `state.ts`, `pipeline.ts`, `doctor.ts`, `cli.ts`, `index.ts` (library API)

## Free demo stack (₹0)

- Topic and script: offline `builtin` topics and `template` scripts (hand-written original facts, no key)
- Voice: `edge-tts` (free, no key; needs internet) with fallback to espeak-ng, then silence
- Visuals: offline `cards` provider (procedural gradient and starfield PNGs)
- Captions: estimated word timing from audio duration
- Publisher: `dry-run` only. No upload is ever made during build or demo.

## Safety rules baked in

- `run --dry-run` never loads the publisher network code and never posts. Tests assert no network calls.
- YouTube defaults: `privacyStatus: private`, `containsSyntheticMedia: true`, `madeForKids: false` (all configurable).
- No scraping, no browser automation, no login automation. Official APIs and user's own OAuth only.
- Secrets only via env vars or the user's config dir. `.env` and token files are gitignored.
- README disclaimer: follow platform rules, spam and repetitive-content policies, AI-content labelling; only use content you have rights to.

## Milestones and ETA (from 28 Nov 2026, ~14:30 IST)

| Milestone | ETA |
|---|---|
| M0 names + PLAN.md | +15 min |
| M1 scaffolding, config, registry, state, captions | +45 min |
| M2 providers (LLM, TTS, visuals) + ffmpeg assembly | +1h45 |
| M3 publishers, scheduler, CLI, doctor | +2h30 |
| M4 tests, README/CONTRIBUTING/CI, demo MP4 + frames, commit | +3h30 |

## Decisions (28 Nov 2026)

1. **Name:** hushreel (unscoped on npm).
2. **Licence:** MIT, copyright holder Densa Labs.
3. **Repo:** `densa850-lab/hushreel`, public.
4. **npm:** unscoped `hushreel`.
5. **Scope:** Instagram and TikTok stay documented stubs in v0.1.
6. **YouTube note:** API projects that have not passed Google's compliance audit can only upload as private. Users must complete the audit for public uploads. Documented in README.

## v0.1 build status (28 Nov 2026)

Done: all modules above, CLI (`init`, `run --dry-run`, `schedule`, `doctor`, `auth youtube`, `providers`, `history`, `cron`), vitest suite, README, CONTRIBUTING, CI workflow, MIT LICENSE (Densa Labs). Demo made with `examples/demo.yaml` (edge-tts, offline cards, dry-run).
