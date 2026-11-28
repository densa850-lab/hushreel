# Contributing

Thanks for helping. The project is small on purpose: one pipeline, each stage a swappable provider.

## Setup

```bash
git clone <your fork>
cd hushreel
npm install
npm run typecheck && npm test
npx tsx src/cli.ts doctor
npx tsx src/cli.ts run --dry-run     # needs ffmpeg; makes a local MP4, never uploads
```

You need Node 20+ and ffmpeg (with libx264, libass and the zoompan filter). Tests that need ffmpeg skip themselves if it is missing.

## Adding a provider

1. Implement the stage interface from `src/types.ts` (for example `TtsProvider`).
2. Register it in `src/providers/index.ts` with an id, a one-line description and a factory.
3. Read keys from `ctx.env`, never from files in the repo. Use `ctx.fetch` for HTTP so tests can mock it.
4. Add a test. Mock the network; tests must never make real calls or need real keys.
5. Document it in the README provider table.

## Ground rules

- **Official APIs only.** No scraping, no browser automation, no automated logins, no bypassing rate limits or platform rules. PRs adding these will be closed.
- **No secrets.** Never commit keys, tokens or `.env`. Use obviously fake values in tests.
- **Original content only.** Demo assets must be generated locally or be public-domain/CC0. No copyrighted music, characters or logos.
- Keep AI-disclosure defaults on (`containsSyntheticMedia: true`) and uploads private by default.
- Keep dry-run safe: `--dry-run` must never construct a real publisher or touch the network for publishing.
- Style: TypeScript strict, ESM, small functions, no new dependency without a good reason.

## Pull requests

Run `npm run typecheck && npm test` first. Describe what changed and how you tested it. By contributing you agree your work is released under the project licence.
