# Architecture

How the system works now. Updated at the end of phase 0 (26 Dec 2026).

## What exists

One page and two endpoints. A visitor records up to 28 seconds, sends it,
and gets a transcript back.

```
Browser (app/page.tsx)
  components/transcribe-check.tsx   language picker, calls the endpoint
  components/recorder.tsx           MediaRecorder, tap to start and stop
        |
        |  POST /api/transcribe   (multipart: audio, language; passcode header)
        v
app/api/transcribe/route.ts
  1. lib/guard.ts           passcode check                      -> 401
  2. size and language checks                                   -> 400 / 413
  3. lib/audio/ffmpeg.ts    convert to mono MP3, read duration  -> 400 if over 30 s
  4. lib/supabase/admin.ts  upload to Storage bucket "audio" (private),
                            make a 10-minute signed URL
  5. lib/sarvam             transcribe()
        mock:  return a fixture, send nothing
        live:  cap check against usage_log -> POST api.sarvam.ai/speech-to-text
               -> insert a usage_log row
  6. JSON back: transcript, language, word counts, duration, signed URL
```

`GET /api/health` reports the ffmpeg version and whether mock mode is on.

## The Sarvam wrapper (`lib/sarvam/`)

The only code that talks to Sarvam.

| File | Job |
| --- | --- |
| `index.ts` | Public surface. Today: `transcribe`, `isMock`, the error classes |
| `mode.ts` | Mock unless `SARVAM_MOCK=0` |
| `http.ts` | The single `fetch` to `api.sarvam.ai`. Adds the key, retries a 429 at most twice, never retries a 402 |
| `usage.ts` | Daily cap check before a call, `usage_log` row after it. The day resets at midnight in India |
| `pricing.ts` | Model IDs and prices |
| `stt.ts` | Saaras request and response mapping |
| `mock.ts` | Fixtures |

`chat` (105B), `decide` (Prism), `speak` (Bulbul) and `translate` (Mayura)
are not written yet. Each is added in the phase that first needs it.

## Database

Schema lives in `supabase/migrations/`. Tables: `profiles`, `groups`,
`group_secrets`, `memberships`, `notes`, `daily_prompts`, `episodes`,
`episode_variants`, `listens`, `tts_cache`, `usage_log`.

- Row-level security is on for every table.
- Signed-in members can only select, and only rows of groups they belong
  to. The check is `private.is_member(group_id)`.
- `group_secrets`, `tts_cache` and `usage_log` have no policy, so only the
  server can touch them.
- Visitors who are not signed in can read nothing.
- All writes go through server routes using the secret key.
- `tests/rls/rls.test.ts` proves the above with two users in two groups.

In phase 0 only `usage_log` and the `audio` bucket are used.

## Where each secret lives

| Variable | Local | Production | Reaches the browser |
| --- | --- | --- | --- |
| `SARVAM_API_KEY` | `.env.local` | Vercel env | No |
| `SARVAM_MOCK` | `.env.local` (`1`) | Vercel env (`0` for live) | No |
| `SARVAM_DAILY_CAP_INR` | `.env.local` | Vercel env | No |
| `NEXT_PUBLIC_SUPABASE_URL` | `.env.local` | Vercel env | Yes, by design |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `.env.local` | Vercel env | Yes, by design |
| `SUPABASE_SECRET_KEY` | `.env.local` | Vercel env | No |
| `DEMO_PASSCODE` | `.env.local` | Vercel env | Typed by the visitor |
| `SUPABASE_DB_PASSWORD` | `.env.local` | Nowhere | No. Only the CLI uses it |
| `CRON_SECRET` | `.env.local` | Vercel env (from phase 2) | No |

## Not built yet

Sign-in, groups, the note pipeline after transcription, episodes, the
scheduler, the player.
