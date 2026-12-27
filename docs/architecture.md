# Architecture

How the system works now. Updated after earlier shows, two-way Slack and the code review fixes were merged (27 Dec 2026).

## The shape

```
Browser                         Vercel (Next.js)                 Supabase            Sarvam
-------                         ----------------                 --------            ------
Supabase session in             app/api/**/route.ts              Auth (anonymous)
localStorage                      lib/server/auth.ts  ---------> verifies the token
   |  Authorization: Bearer       reads as the member ---------> Postgres + row-level security
   +----------------------------> writes with secret key ------> Postgres, Storage
                                  lib/pipeline/*
                                  lib/sarvam/*  ---------------------------------> api.sarvam.ai
                                                                 pg_cron every 5 min
                                  /api/cron/build-due <--------- pg_net POST (secret from Vault)
```

## Screens

| Route | Component | Primary action |
| --- | --- | --- |
| `/` | `groups-screen` | Open a group, or create one |
| `/new` | `new-group-screen` | Create group (needs the creation code) |
| `/join/<invite code>` | `join-screen` | Continue, then name and languages |
| `/g/<id>` | `group-home` | Record a note |
| `/g/<id>/play` | `play-screen` | Play the latest show, or with `?date=` an earlier one; owner can close the next one |
| `/g/<id>/shows` | `shows-screen` | Open one of the earlier shows |
| `/g/<id>/settings` | `settings-screen` | Copy invite link |

## Who you are

A new visitor gets an anonymous Supabase account the moment they continue
from an invite link or start creating a group. No email, no password; it
lives in that browser. `lib/client/api.ts` attaches the session token to
every request. `lib/server/auth.ts` `requireUser()` asks Supabase Auth
whether the token is real and returns a database client that acts as that
user.

## Endpoints

| Endpoint | Who | What |
| --- | --- | --- |
| `GET /api/health` | anyone | ffmpeg version, mock or live |
| `GET /api/invites/<code>` | anyone with the code | Group name and inviter |
| `GET /api/me` | signed in | My profile and groups |
| `POST /api/profile` | signed in | My name and two languages |
| `POST /api/groups` | signed in + creation code | Create a group |
| `POST /api/groups/join` | signed in + invite code | Join |
| `GET /api/groups/<id>` | member | Members, who has sent, show status, question of the day |
| `PATCH /api/groups/<id>` | owner | Change the group type, give-to-get, or the Slack webhook |
| `PATCH /api/groups/<id>/me` | member | Whether the host may say I was missed |
| `POST /api/groups/<id>/notes` | member | Send a note, or a voice reply to a clip |
| `POST /api/groups/<id>/build` | owner | Close the open show now, or remake one |
| `GET /api/groups/<id>/show` | member | Latest show in my listening language, or "locked" under give-to-get. `?date=YYYY-MM-DD` gives an earlier one |
| `GET /api/groups/<id>/shows` | member | Dates of the latest show and the earlier ones I can open |
| `GET /api/groups/<id>/notes/<note>/text` | member | Clip text in my language |
| `POST /api/groups/<id>/show/mp3` | member who may play it | The show in my language as one MP3 file; takes the same `?date=` |
| `POST /api/cron/build-due` | `CRON_SECRET` | Build shows whose cut-off passed |
| `GET /api/demo` | anyone | Which demos exist |
| `POST /api/demo` | signed in | My private copy of a demo group |

## A note, end to end: `POST /api/groups/<id>/notes`

```
requireUser, membership check            401 / 404
size check, 10 notes per member per show 413 / 429
which show?  lib/server/group.ts         the earliest show not yet built
lib/pipeline/note.ts  processNote()
  1. lib/audio/ffmpeg.ts    convert to mono MP3, refuse over 30 s
  2. Storage                notes/<id>.mp3
  3. notes row              status "uploaded"
  4. lib/sarvam transcribe  Saaras, the member's speak-in language, word times
  5. lib/sarvam chat        105B: English gist + first and last word of the clip
  6. lib/pipeline/judge.ts  Prism, one request: fine to play? what kind?
                            how newsworthy? A failure here does not fail the note
  7. lib/pipeline/clip.ts   pickSpan(): 4 to 12 seconds, ending on a sentence
  8. ffmpeg cuts the clip   with a fade; refused if it measures as silent
  9. notes row              transcript, words, gist, safe_to_air, category,
                            score, clip, status "transcribed"
     any failure after 3    status "failed"
```

## A show: `lib/pipeline/episode.ts` `buildEpisode()`

Called by the owner's button and by the schedule. Same function.

```
1. insert episodes row (unique on group + show date). If it exists:
     building and recent -> stop      ready and not forced -> return it
     4 builds used -> stop            otherwise claim it by bumping build_count
2. notes that may air (Prism did not withhold them), best score first,
   at most 8, at least one per member: lib/pipeline/select.ts.
   None -> status "empty". The first is the headline.
   lib/pipeline/engagement.ts: who gave, the streak, who was missed.
   A call-in carries what it is answering into the script.
3. persona and voice from the group type: lib/pipeline/persona.ts
   languages = members' listening languages, most common first, at most 3
   for each language:
     lib/sarvam chat        105B (conversations) writes a greeting, an intro
                            and a line-after per note, and a sign-off. A note
                            in another language gets a recap in its line-after
     lib/pipeline/script.ts checks every part and lays out the airing order;
                            up to 3 attempts
     lib/sarvam speak       Bulbul per host line, three at a time;
                            tts_cache checked first
     episode_variants row   the manifest for that language
4. episodes status "ready", with streak, contributor and member counts;
   any failure -> "failed"
```

## Show dates and the schedule

A show is named after the date of its cut-off (default 06:00 Asia/Kolkata).
`lib/pipeline/dates.ts` works out which show a note belongs to;
`lib/pipeline/due.ts` works out which shows the schedule should build.
`pg_cron` calls `private.call_build_due()` every 5 minutes, which posts to
`/api/cron/build-due`. The endpoint answers immediately and builds up to 3
shows afterwards.

## Listening

`GET /api/groups/<id>/show` calls `lib/server/show.ts` `showFor()`. The
list of shows a member can go to is read as the member, so row-level
security applies the join boundary. For the latest show give-to-get comes
next: a member who has not sent a note for it or since gets `locked: true`
and nothing else, however recently they joined. Only then is the manifest
read, with the server's key, the member's listening language picked, and
each storage path swapped for a one-hour signed link. The player uses one audio element and moves
to the next segment when the current one ends. "Read what X said" fetches
the clip's words, translated by Mayura if the note is in another language;
it answers only for the member's own notes and for clips in a show
`showFor()` says they may play.

Members cannot read manifests, summaries, transcripts or clip text from the
database themselves (see Database), so the lock cannot be walked around
with the publishable key. All of it is read with the server's key after
the route has checked membership and the lock.

## Earlier shows

A member can go back through the latest show and the 7 before it. Three
things decide what they get, in this order:

```
1. Row-level security      private.can_see_show(group, created_at):
   (the database)          shows built since I joined, plus the one that
                           was the latest when I joined. Nothing older.
2. lib/server/show.ts      visibleShows(): the newest 8 ready shows, read
   visibleShows()          as the member, newest first by created_at.
3. lib/pipeline/           pickShow(): no date = the first; a date = the
   engagement.ts           show on it, or nothing. "Latest" is its place
                           in the list, never whether a date was sent.
                           canPlay(): give-to-get for the latest show;
                           an earlier show is always open.
```

A date that is outside the window, not built, or from before the member
joined gets the same 404 (`show_not_found`). `showFor()` is the one
function the player, the MP3 download and the clip text all call, so they
cannot disagree. An earlier show has no voice reply, no remake and no owner panel.

"Latest" means first built most recently. A remake changes `updated_at`
but not `created_at`, so it cannot change which show is the latest.

Both limits D28 accepted are closed by the review fixes (D30): members
cannot read transcripts, gists, manifests or summaries from the database
at all, so neither the join boundary nor give-to-get can be walked around
with a direct query. What a member can still read directly is who sent a
note and when, for any date.

## The Sarvam wrapper (`lib/sarvam/`)

The only code that talks to Sarvam.

| File | Job |
| --- | --- |
| `index.ts` | Public surface: `transcribe`, `chat`, `decide`, `speak`, `translate`, `isMock`, errors |
| `mode.ts` | Mock unless `SARVAM_MOCK=0` |
| `http.ts` | The single `fetch`. Adds the key, retries a 429 at most twice, never a 402 |
| `usage.ts` | Daily cap check before a call, `usage_log` row after it |
| `pricing.ts` | Model IDs and prices |
| `stt.ts` | Saaras |
| `chat.ts` | Sarvam 105B, JSON schema answer, reasoning off, `max_tokens` always set |
| `tts.ts` | Bulbul, with the speech cache in front |
| `translate.ts` | Mayura |
| `prism.ts` | Sarvam Prism: yes/no, pick-one and scale questions with probabilities |
| `mock.ts` | Fixtures |

All five Sarvam products are now in the pipeline.

## Idempotency

| Step | Key | What stops a second payment |
| --- | --- | --- |
| Build | `episodes (group_id, show_date)` unique | A ready show is returned, not rebuilt |
| Rebuild | `build_count` compare-and-set | Only one caller claims; 4 per show |
| Scheduled build | same row | A second cron run finds the episode and skips it, unless it failed once or has been "building" for over 5 minutes (its function died) |
| Host speech | `tts_cache.content_hash` | Same model, language, voice, text |
| Clip text | `note_translations (note_id, language)` | Read before translating |
| Question | `daily_prompts`, `prompt_translations (question, language)` | Fixed once per show; translated once per language for all groups |

A note is not idempotent: sending the same recording twice makes two notes.
The cap of 10 per member per show bounds it.

Around the build claim:

- A remake that fails puts the show back to "ready" with its old variants;
  only a first build that fails is marked "failed".
- Just before a note is saved as usable, its show date is checked again. If
  that show closed while the note was being transcribed, the note moves to
  the next open show instead of being left on one that will never rebuild.
- Every request to Sarvam gives up after 45 seconds and is reported as
  Sarvam being down, so a build cannot hang until its function is killed.
- The daily cap is summed in the database (`usage_spent_since`), not by
  fetching rows, which stopped counting at 1,000 rows.

## Database

Schema lives in `supabase/migrations/`. Tables: `profiles`, `groups`,
`group_secrets`, `memberships`, `notes`, `note_translations`,
`daily_prompts`, `prompt_translations`, `episodes`, `episode_variants`, `listens`, `tts_cache`,
`usage_log`.

- Row-level security is on for every table.
- Signed-in members can only select, and only rows of groups they belong
  to. The check is `private.is_member(group_id)`.
- `episodes`, `episode_variants` and `listens` are narrower: only shows
  built since the member joined, plus the latest one from before
  (`private.can_see_show`).
- Show content is not readable by members at all: `episode_variants` and
  `note_translations` have no grant, and on `notes` and `episodes` members
  are granted only the columns the group screen needs (who sent a note,
  the state of each show), not transcripts, gists, paths or the summary.
  This is what makes give-to-get hold against a direct database read.
- `group_secrets`, `tts_cache`, `usage_log` and `prompt_translations` have
  no policy, so only the server can touch them.
- A note Prism withheld is readable only by its sender.
- Visitors who are not signed in can read nothing.
- All writes go through server routes using the secret key.
- `tests/rls/rls.test.ts` proves the above with two users in two groups.

Not used yet: `listens`. `group_secrets` holds a team's Slack webhook. Give-to-get and the streak are
worked out from notes and stored on episodes, so `listens` was not needed.

There is no local database. Local runs and `scripts/e2e-mock.mjs` use the
real project; the script deletes what it creates.

## Where each secret lives

| Variable | Local | Production | Reaches the browser |
| --- | --- | --- | --- |
| `SARVAM_API_KEY` | `.env.local` | Vercel env | No |
| `SARVAM_MOCK` | `.env.local` (`1`) | Vercel env (`0`) | No |
| `SARVAM_DAILY_CAP_INR` | `.env.local` | Vercel env | No |
| `NEXT_PUBLIC_SUPABASE_URL` | `.env.local` | Vercel env | Yes, by design |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `.env.local` | Vercel env | Yes, by design |
| `SUPABASE_SECRET_KEY` | `.env.local` | Vercel env | No |
| `DEMO_PASSCODE` (the creation code) | `.env.local` | Vercel env | Typed by whoever creates a group |
| `CRON_SECRET` | `.env.local` | Vercel env, and Supabase Vault as `cron_secret` | No |
| `SUPABASE_DB_PASSWORD` | `.env.local` | Nowhere | No. Only the CLI uses it |

The app's public address is also in Vault, as `app_url`.

## Teams, Slack and the MP3 file

A team group is a family group with different rules, not a different
pipeline. Prism sorts each note into done, doing, blocked or decision
instead of the family categories. After a team show is built,
`lib/pipeline/summary.ts` asks Sarvam 105B to sort the notes' English gists
into four lists, and the result is stored on the episode as text and shown
on the play screen.

There are two ways to Slack. A team group tied to a channel
(`group_secrets.slack_channel_id`, one group per channel) gets one message
from the Tayori bot: the show as an MP3 in the group's Slack language
(`groups.slack_lang`), with the summary as its comment. `lib/slack.ts`
`uploadToChannel()` asks Slack for an upload address, sends the bytes there
without the token, then completes the upload naming the channel. The MP3 is
the same file the download uses (`lib/server/show.ts` `showMp3Path()`).
`groupLanguages()` puts the Slack language first so that variant exists. If
the audio fails, the summary is posted as text. Connecting a channel
(`PATCH /api/groups/<id>` with `slackChannelId`) is kept only if the bot can
post its "connected" message there. The bot token is `SLACK_BOT_TOKEN`
(`.env.local` and Vercel env, never the browser).

Otherwise, if the owner pasted a Slack incoming webhook in settings, the
summary is posted to it as text. `lib/slack.ts` accepts only addresses of the form
`https://hooks.slack.com/services/X/Y/Z`, so the server cannot be made to
call anything else. The address is stored in `group_secrets`, which no
browser can read; the group endpoint answers only `slackConnected`.
`summary_posted_at` is set once, so remaking a show does not post twice.
The text is escaped (`&`, `<`, `>`) so a name or a note cannot ping a
channel or post a disguised link.

`GET /api/groups/<id>/show/mp3` uses the same rule as the player
(`lib/server/show.ts`): a member locked out by give-to-get gets nothing.
It downloads the segments, joins them with ffmpeg and keeps the file in
storage (`episode_variants.mp3_path`) for the next request.

## Hear a demo

A visitor to the home page can hear a finished show with one tap and no
recording. Two kinds of group make that work.

- **Template groups** are made once by `scripts/seed-demo.ts`: family,
  friends and team, four seeded people each, three finished shows and three
  notes left waiting. `groups.demo_key` marks them. Nobody visits them, the
  schedule never builds them, and their dates are fixed in January 2026.
- **A copy** is what a visitor gets: a private group they own, marked by
  `groups.demo_source`. `lib/server/demo.ts` `planCopy()` turns the
  template's rows into new rows that point at the same audio files, so a
  copy makes no Sarvam call. Dates move so the newest show is always the
  day before the open one. Copied notes and shows carry `copied_from`.

```
tap "Hear a family's show"            components/groups-screen.tsx
  ensureSession()                     anonymous account, as for an invite
  POST /api/demo { kind, lang }       app/api/demo/route.ts
    no profile -> "Guest", listening in the browser's language
    copyDemo()                        the copy they already have, or:
      read the template (6 queries), planCopy(), insert the rows
  /g/<copy>/play                      the latest show, in their language
```

What a visitor can then do, and what bounds it (`lib/limits.ts`):

| Action | Rule | Bound |
| --- | --- | --- |
| Listen | Give-to-get is off in a copy | No Sarvam call |
| Switch language | "Listen in" on the play screen changes their listening language | The family's newest show has all 11; others fall back |
| Read a clip | Translations are stored on the original note and shared by every copy | Each clip is translated once per language, ever |
| Send a note | Asked for a name and speaking language first (`guest-gate.tsx`) | 3 notes per show |
| Make the next show | They are the owner, so "close it now" works; one language, theirs | 2 builds per copy, 25 a day across the site |
| Wait for 06:00 | Nothing: `/api/cron/build-due` skips templates and copies | Nothing |

A visitor who clears their browser is a new person, so the per-copy numbers
are a courtesy. The site-wide 25 a day and the daily cap are the bounds.

A copy's open show is the one its waiting notes are in, even after the
cut-off passes (`lib/server/group.ts`), because nothing builds it but the
visitor.

The seed checks every note before it pays for any show: a note Prism
withheld, or one heard as the wrong language, stops that group, and
`--redo-notes` remakes only such notes. A show that stopped half way is
finished by building only its missing languages.

`seed-demo.ts --delete` removes templates, every copy, the audio of
original notes (visitors' included) and the seeded people. It keeps the
speech cache.

## Errors and interface text

Every failing endpoint answers `{ error, code }` (`lib/api-errors.ts`).
The browser shows the line for the code in the member's listening language
and falls back to the English `error` text.

All interface text lives in `lib/i18n/en.ts` (130 lines). The other ten
languages are JSON files in `lib/i18n/locales/`, written by Sarvam 105B
with `scripts/gen-i18n.ts` and checked in. A unit test fails if a language
is missing a line or loses a `{placeholder}`. Nothing is translated at run
time. `components/i18n.tsx` gives screens `t()`, a date formatter and
`problem()` for errors.

When a build fails, the episode stores a `fail_reason` code and the group
home shows the matching line.

## Not built yet

Weekly special.
