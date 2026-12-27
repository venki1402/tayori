# Tayori

Tayori turns a group's daily voice notes into a short multilingual radio
show. The full spec is docs/PROJECT.md. At the start of every session, read
docs/PROJECT.md and docs/progress.md before doing anything else.

## Who you are working with

I am a solo developer building this for the Sarvam AI hackathon (deadline
30 Dec 2026). I want to understand the architecture, not only receive
working code. I would much rather be told I am wrong than be agreed with.

## How to work with me

- Disagree first. If I ask for something you think is a mistake (wrong for
  the architecture, insecure, wasteful of credits, or more complex than the
  problem needs), say so and explain why before doing anything. If I still
  want it, do it and record the disagreement in docs/decisions.md.
- Ask instead of assuming. When a choice depends on my preference, on
  product intent, or on anything the docs do not settle, stop and ask.
  Batch your questions and give your recommended answer with each one.
  Anything you can check yourself (docs, code, a command), check instead
  of asking.
- Plan before code. For any change that touches more than one file, write
  a short plan and wait for my approval.
- Explain as you build. Before creating a file, say in one sentence what
  it is for. At the end of a phase, walk me through one request end to end.
- Report honestly. Say what you skipped, what failed and what you could
  not verify. Never call something working unless you ran it.
- Commit after each working step with a plain message. Push at the end of
  the session once I confirm.

## Facts come from the docs

Sarvam's APIs change often and your memory of them is probably out of date.
Before writing or changing any Sarvam call, check the docs through the
sarvam-docs MCP server, or start from https://docs.sarvam.ai/api/llms.txt.
Do the same for neobrutalism components and Supabase.

Checked on 26 Dec 2026 (re-verify before relying on them):
- Auth header: api-subscription-key. Key lives in SARVAM_API_KEY, server
  side only.
- Models: saaras:v4, bulbul:v4-flash, sarvam-105b, sarvam-prism, mayura:v1.
  Always set the model explicitly.
- Speech to text: POST https://api.sarvam.ai/speech-to-text, 30 seconds
  max per request, omit language_code to auto-detect, use
  timestamp_granularity for timestamps.
- Prism: POST https://api.sarvam.ai/v2/systemone, question types noul,
  choice and score. Generation parameters are rejected.
- Text to speech: 2,500 characters per REST request, audio returned as
  base64.
- Translate: POST https://api.sarvam.ai/translate, mayura:v1 takes 1,000
  characters per request.
- 402 means credits are exhausted (do not retry). 429 is a rate limit
  (retry with backoff).

## Credits are scarce

The whole project has about 1,000 rupees of Sarvam credits.

- All Sarvam calls go through lib/sarvam/. Nothing else imports the SDK.
- SARVAM_MOCK=1 is the default in development and in tests, and returns
  fixtures. Ask before running anything live and say roughly what it costs.
- Every live call writes a row to usage_log.
- Cache generated speech by a hash of text, language and voice.
- Never put a live call inside a loop, a test or a retry without a cap.

## Stack

Next.js (App Router), TypeScript in strict mode, Tailwind v4, shadcn/ui
with neobrutalism components, Supabase (Postgres, Auth, Storage, row-level
security), pnpm.

## Guardrails

- Row-level security on every table. A member reads only their own groups'
  data. There is a test that proves it.
- Secrets live in environment variables. Never commit .env files. Never
  log transcripts or audio URLs.
- Schema changes happen only through migration files.
- Pipeline steps are idempotent: keyed by group, show date and step.
- UI: one primary action per screen, designed at 375px first, touch
  targets at least 48px. See the UI section of docs/PROJECT.md.

## Docs you maintain

- docs/architecture.md: how the system works now. Update after each phase.
- docs/decisions.md: one entry per decision with options, choice, reason
  and date.
- docs/progress.md: done, next, known problems. Update before the session
  ends.

## Commands

- `pnpm dev`: run the app at http://localhost:3000 (mock mode unless
  `SARVAM_MOCK=0` is in `.env.local`).
- `pnpm test`: unit tests. Never reach Sarvam; `fetch` is replaced.
- `pnpm test:rls`: row-level security test. Runs against the real Supabase
  project with throwaway users and cleans up after itself.
- `node scripts/e2e-mock.mjs http://localhost:3111 <recording.webm>`: the
  whole group flow over HTTP against a local server started with
  `SARVAM_MOCK=1 pnpm start -p 3111`. Refuses to run against a live server.
- `ALLOW_LIVE_SPEND=1 pnpm dlx tsx scripts/e2e-live.ts https://<site> <dir>`:
  the same flow LIVE on a deployed site with spoken notes made by Bulbul in
  three languages. Costs about ₹10. Ask before running it.
  `scripts/e2e-live-engagement.ts` does the same for give-to-get, the
  streak, who we missed and voice replies, for about ₹6.
  `scripts/e2e-live-languages.ts https://<site>` takes all 11 languages
  through speaking and listening and rewrites `docs/languages.md`, for
  about ₹19.
- `pnpm dlx tsx scripts/seed-demo.ts`: seed the three demo groups in MOCK
  mode (free, keyed `mock-...`, never offered on the live site). Then
  `node scripts/e2e-demo-mock.mjs http://localhost:3111` checks "Hear a
  demo" against a local mock server. Remove the mock data the same day with
  `pnpm dlx tsx scripts/seed-demo.ts --delete --yes`.
- `ALLOW_LIVE_SPEND=1 pnpm dlx tsx scripts/seed-demo.ts --live --cap=150`:
  the same seed LIVE. About ₹72, stops at ₹90, safe to run again. Ask
  before running it. `--delete --live --yes` removes the live demo groups
  and every visitor's copy.
- `ALLOW_LIVE_SPEND=1 pnpm dlx tsx scripts/gen-i18n.ts`: regenerate the interface dictionaries
  in `lib/i18n/locales/` with Sarvam 105B after changing `lib/i18n/en.ts`.
  Live, about ₹1. Ask first.
- `pnpm lint` and `pnpm typecheck`.
- `pnpm build`, then `pnpm start` to run the production build locally.
- Migrate: write SQL in a new file under `supabase/migrations/`
  (`supabase migration new <name> </dev/null`, which hangs without the
  redirect), then `supabase db push --remote -p "$SUPABASE_DB_PASSWORD"`.
  There is no local database; Docker is not used.
- Deploy: push to `main`. Vercel builds and deploys it.