# Architecture

How the system works now. Updated during phase 1 (26 Dec 2026).

## What exists

Two screens and five endpoints, for one seeded group in two languages
(Telugu and English). There is no sign-in; every endpoint except health needs the
`DEMO_PASSCODE` header.

```
/        components/home-screen.tsx   pick your name, record, see who has sent
/play    components/play-screen.tsx   close today's show, then play it
```

### When a note is sent: `POST /api/notes`

```
app/api/notes/route.ts      passcode, size, 10 notes per member per day
lib/pipeline/note.ts        processNote()
  1. check the sender is a member of the group
  2. lib/audio/ffmpeg.ts    convert to mono MP3, refuse over 30 s
  3. Storage                notes/<id>.mp3
  4. notes row              status "uploaded"
  5. lib/sarvam transcribe  Saaras, the language the member picked, word times
  6. lib/sarvam chat        105B: English gist + first and last word of the clip
  7. lib/pipeline/clip.ts   pickSpan(): 4 to 12 seconds, ending on a sentence
  8. ffmpeg cuts the clip   with a fade; refused if it measures as silent
                            Storage clips/<id>.mp3
  9. notes row              transcript, words, gist, clip, status "transcribed"
     any failure after 4    status "failed"
```

### When the show is closed: `POST /api/episodes/build`

```
lib/pipeline/episode.ts     buildEpisode(group, date, language, { force })
  1. insert episodes row (unique on group + date). If it exists:
       building and recent -> stop      ready and not forced -> return it
       4 builds used -> stop            otherwise claim it by bumping build_count
  2. no usable notes -> status "empty"
  for each language (Telugu, English):
  3. lib/sarvam chat        105B (conversations) writes greeting, an intro and
                            a line-after for each note, and a sign-off
     lib/pipeline/script.ts validateScript() checks them and lays out the
                            airing order; up to 3 attempts
  4. lib/sarvam speak       Bulbul per host line; tts_cache checked first
  5. episode_variants row   the manifest for that language
  then episodes status "ready"
     any failure            status "failed"
```

### When someone listens: `GET /api/episodes/today`

Reads the manifest, swaps each storage path for a one-hour signed link, and
returns the segments. The player uses one audio element and moves to the
next segment when the current one ends.

`GET /api/group` lists members and who has posted. `GET /api/health`
reports the ffmpeg version and whether mock mode is on.

### Idempotency

| Step | Key | What stops a second payment |
| --- | --- | --- |
| Build | `episodes (group_id, show_date)` unique | A ready show is returned, not rebuilt |
| Rebuild | `build_count` compare-and-set | Only one caller claims; 4 per show |
| Host speech | `tts_cache.content_hash` | Same model, language, voice, text |

A note is not idempotent yet: sending the same recording twice makes two
notes. The cap of 10 per member per day bounds it.

## The Sarvam wrapper (`lib/sarvam/`)

The only code that talks to Sarvam.

| File | Job |
| --- | --- |
| `index.ts` | Public surface: `transcribe`, `chat`, `speak`, `isMock`, the error classes |
| `mode.ts` | Mock unless `SARVAM_MOCK=0` |
| `http.ts` | The single `fetch` to `api.sarvam.ai`. Adds the key, retries a 429 at most twice, never retries a 402 |
| `usage.ts` | Daily cap check before a call, `usage_log` row after it. The day resets at midnight in India |
| `pricing.ts` | Model IDs and prices |
| `stt.ts` | Saaras request and response mapping |
| `chat.ts` | Sarvam 105B with a JSON schema answer, reasoning off, `max_tokens` always set |
| `tts.ts` | Bulbul, with the speech cache in front of it |
| `mock.ts` | Fixtures |

`decide` (Prism) and `translate` (Mayura) are not written yet. Each is
added in the phase that first needs it. In mock mode `chat` returns a
fixture supplied by the caller and `speak` stores a short tone.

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

Not used yet: `daily_prompts`, `listens`, `group_secrets`.

Local runs use the same Supabase project as production (there is no local
database). `node scripts/reset-today.mjs` removes today's demo notes and
show after a local mock run; `node scripts/seed-demo.mjs` creates the demo
group.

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

Sign-in, real groups and invites, more than one language, Prism scoring,
the scheduler, clip translation.
