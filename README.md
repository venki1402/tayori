# Tayori

Tayori turns a group's daily voice notes into a short radio show. Each member
records one note in their own language, and an AI host stitches the notes,
with the members' real voices, into a show that each member hears in the
language they chose.

Built solo for the Sarvam AI Year-End Hackathon (25 to 30 Dec 2026).

- **Live app:** https://tayori.venki.tech
- **Demo video:** https://tayori.venki.tech/demo.mp4 (2 min 47 s, recorded on the live site; the file is [`public/demo.mp4`](public/demo.mp4))
- **Try it without setting anything up:** open the live app and tap "Hear a family's show". You get a private copy of a seeded group with three days of shows, in 11 languages for the newest one, and can record a note into it.
  Groups are invite-only, so the live link shows an empty home screen until
  you open an invite.

## Sarvam products

Five products, each doing a job the show cannot run without. Every call goes
through one wrapper, `lib/sarvam/`, which holds the only `fetch` to
`api.sarvam.ai`, logs each live call's cost, enforces a daily spend cap and
has a mock mode.

| Product | Model | What it does here | Wrapper | Called from |
| --- | --- | --- | --- | --- |
| Saaras | `saaras:v4` | Transcribes each note in the member's language, with a start and end time for every word | [`lib/sarvam/stt.ts`](lib/sarvam/stt.ts) | [`lib/pipeline/note.ts`](lib/pipeline/note.ts) |
| Sarvam 105B | `sarvam-105b`, `sarvam-105b-conversations` | Writes a one-line English gist of each note and picks the words to air; writes the host's script directly in each listening language; sorts a team's notes into a written summary | [`lib/sarvam/chat.ts`](lib/sarvam/chat.ts) | [`lib/pipeline/note.ts`](lib/pipeline/note.ts), [`lib/pipeline/episode.ts`](lib/pipeline/episode.ts), [`lib/pipeline/summary.ts`](lib/pipeline/summary.ts) |
| Sarvam Prism | `sarvam-prism` | Judges each note in one request: is it fine to play, what kind of note is it, how newsworthy is it. The best note leads the show; an unsafe one is withheld | [`lib/sarvam/prism.ts`](lib/sarvam/prism.ts) | [`lib/pipeline/judge.ts`](lib/pipeline/judge.ts) |
| Bulbul | `bulbul:v4-flash` | Speaks the host's lines in each listening language. Speech is cached by text, language and voice | [`lib/sarvam/tts.ts`](lib/sarvam/tts.ts) | [`lib/pipeline/episode.ts`](lib/pipeline/episode.ts) |
| Mayura | `mayura:v1` | Translates the words of a clip into the listener's language when they tap it, and the question of the day | [`lib/sarvam/translate.ts`](lib/sarvam/translate.ts) | [`app/api/groups/[id]/notes/[noteId]/text/route.ts`](app/api/groups/%5Bid%5D/notes/%5BnoteId%5D/text/route.ts), [`lib/server/question.ts`](lib/server/question.ts) |

The interface text in ten Indian languages (`lib/i18n/locales/`) was also
written by Sarvam 105B, once, with [`scripts/gen-i18n.ts`](scripts/gen-i18n.ts).

## Architecture

```mermaid
flowchart TB
  subgraph upload["When a note is sent"]
    direction TB
    A["Record in the browser, up to 30 s"] --> B["ffmpeg: convert to MP3"]
    B --> C["Saaras: transcript and word times"]
    C --> D["Sarvam 105B: English gist, words to air"]
    D --> E["Prism: fine to play? kind? how newsworthy?"]
    E --> F["ffmpeg: cut the clip, 4 to 12 s"]
  end

  subgraph build["At the group's cut-off, or when the owner closes the show"]
    direction TB
    G["Order notes by Prism score, best first"] --> H["Sarvam 105B: host script, one per listening language"]
    H --> I["Bulbul: host speech, cached"]
    I --> J["Save one manifest per language"]
    J --> K["Team groups: Sarvam 105B summary, posted to Slack"]
  end

  subgraph listen["When a member listens"]
    direction TB
    L["Load the manifest in my listening language"] --> M["Play host lines and real clips in order"]
    M --> N["Tap a clip: Mayura translates its words, cached"]
  end

  F --> DB[("Supabase: Postgres with row-level security, Storage")]
  DB --> G
  J --> DB
  DB --> L
  CRON["pg_cron, every 5 minutes"] --> G
```

Three decisions shape the rest:

- **A show is a manifest, not an audio file.** It is an ordered list of host
  lines (generated speech) and member clips (their own recordings). The
  player plays them in sequence, so every language shares the same clips and
  nothing is stitched unless someone asks for the MP3.
- **One show per listening language, not per listener.** Cost grows with
  languages, at most three per group, not with people.
- **Prism sees the English gist and the original words.** The gist is there
  because Prism's documented confidence is lower on Indian-language input;
  the original words are there because a summary can smooth over what makes
  a note unsafe to play.

The app is Next.js (App Router) on Vercel, with Supabase for the database,
anonymous sign-in and audio storage. A member can read only their own
groups' rows; `tests/rls/rls.test.ts` proves it. More detail:
[docs/architecture.md](docs/architecture.md) for how it works now,
[docs/decisions.md](docs/decisions.md) for why, and
[docs/PROJECT.md](docs/PROJECT.md) for the original spec (parts of it were
overruled by later decisions).

## Languages

A member can speak and listen in any of these eleven. Each was taken through
the live site on 27 Dec 2026 by
[`scripts/e2e-live-languages.ts`](scripts/e2e-live-languages.ts): a spoken
note went in, and a show came out with the host speaking that language.

| Language | Code | Note understood (Saaras) | Words timed | Gist, score and clip (105B, Prism) | Host speaks it (Bulbul) | Clip text (Mayura) | Interface lines |
| --- | --- | --- | --- | --- | --- | --- | --- |
| हिन्दी Hindi | `hi-IN` | yes | 24/24 | yes | yes | yes | 125/125 |
| বাংলা Bengali | `bn-IN` | yes | 20/20 | yes | yes | yes | 125/125 |
| தமிழ் Tamil | `ta-IN` | yes | 18/18 | yes | yes | yes | 125/125 |
| తెలుగు Telugu | `te-IN` | yes | 14/14 | yes | yes | yes | 125/125 |
| ગુજરાતી Gujarati | `gu-IN` | yes | 20/20 | yes | yes | yes | 125/125 |
| ಕನ್ನಡ Kannada | `kn-IN` | yes | 16/16 | yes | yes | yes | 125/125 |
| മലയാളം Malayalam | `ml-IN` | yes | 18/18 | yes | yes | yes | 125/125 |
| मराठी Marathi | `mr-IN` | yes | 18/18 | yes | yes | yes | 125/125 |
| ਪੰਜਾਬੀ Punjabi | `pa-IN` | yes | 26/26 | yes | yes | yes | 125/125 |
| ଓଡ଼ିଆ Odia | `od-IN` | yes | 21/21 | yes | yes | yes | 125/125 |
| English (India) | `en-IN` | yes | 22/22 | yes | yes | yes | 125/125 |

What this does not show: whether the wording or the voices are good. The
notes in the check were themselves spoken by Bulbul, and nobody who speaks
most of these languages has listened yet. Full results and what each column
means: [docs/languages.md](docs/languages.md).

## Setup

Mock mode (`SARVAM_MOCK=1`) is the default. It returns fixtures instead of
calling Sarvam, so nothing below spends credits and no Sarvam key is needed.

### 1. Build and test, no accounts needed

Needs Node 24 (the version this was tested on) and git.

```bash
git clone https://github.com/venki1402/tayori.git
cd tayori
corepack enable          # provides the pnpm version pinned in package.json
pnpm install             # also downloads the ffmpeg binary the server uses
cp .env.example .env.local
pnpm typecheck
pnpm lint
pnpm test                # unit tests; fetch is replaced, Sarvam is never reached
pnpm build
SARVAM_MOCK=1 pnpm start -p 3111
```

In a second terminal:

```bash
curl http://localhost:3111/api/health
# {"ffmpeg":"...","sarvamMock":true}
```

The pages are served at http://localhost:3111, but every screen needs a
database to do anything, which is the next part. Until then the data
endpoints answer 500 ("Supabase environment variables are not set").

### 2. Run the whole app on your own Supabase project

There is no local database; the app talks to a hosted Supabase project.
Needs a free [Supabase](https://supabase.com) account and the
[Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started).

1. Create a project. Note its project ref and database password.
2. Turn on anonymous sign-ins on the project's Authentication providers
   page (`https://supabase.com/dashboard/project/_/auth/providers`). Members
   sign in this way, and it was off on the project this app was built on.
3. Fill in `.env.local`:

   | Variable | Value |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL (Project Settings > API Keys) |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key |
   | `SUPABASE_SECRET_KEY` | Secret key. Server only |
   | `SUPABASE_DB_PASSWORD` | Database password. Only the CLI uses it |
   | `DEMO_PASSCODE` | Any phrase you choose. The app asks for it when someone creates a group |
   | `CRON_SECRET` | Any long random string |

4. Create the tables, policies and the private `audio` bucket:

   ```bash
   supabase login
   supabase link --project-ref <your project ref>
   supabase db push --remote -p "<your database password>"
   ```

5. Check it:

   ```bash
   pnpm test:rls          # row-level security, with throwaway users it deletes
   pnpm dev               # http://localhost:3000, mock mode
   ```

   Open http://localhost:3000/new, enter your name, languages and the
   `DEMO_PASSCODE` phrase, and record a note. In mock mode the transcript and
   the host's lines are fixtures, not what you said.

6. Optional, the whole group flow over HTTP (two members, an outsider who is
   refused everywhere, notes, a show per language). It needs any short
   recording; ffmpeg can make one:

   ```bash
   node_modules/ffmpeg-static/ffmpeg -f lavfi -i "sine=frequency=440:duration=5" -c:a libopus note.webm
   pnpm build                            # again: see the note below
   SARVAM_MOCK=1 pnpm start -p 3111      # in one terminal
   node scripts/e2e-mock.mjs http://localhost:3111 note.webm
   ```

   The build from part 1 has empty Supabase settings baked into its
   browser code (`NEXT_PUBLIC_*` values are fixed at build time), so
   `pnpm start` needs a fresh `pnpm build` after `.env.local` is filled in.
   `pnpm dev` does not.

7. Optional, shows that build themselves at the cut-off. Deploy the app
   somewhere Supabase can reach, then run this in the Supabase SQL editor:

   ```sql
   select vault.create_secret('https://<your app address>', 'app_url');
   select vault.create_secret('<the CRON_SECRET value>', 'cron_secret');
   ```

   Without it, the group owner's "Close it now and make the show" button on
   the play screen does the same job.

### 3. Real Sarvam calls

Set `SARVAM_API_KEY` and `SARVAM_MOCK=0` in `.env.local`. Live calls are
refused unless `SARVAM_DAILY_CAP_INR` is set, and stop for the day once that
many rupees are logged in the `usage_log` table. The estimate from Sarvam's
list prices is about ₹6.50 for a show of five notes in two languages; host
speech is about 80% of it.

### What was checked

Part 1 was run from a fresh clone on 27 Dec 2026 (macOS, Node 24.16), with
two differences from the text: the clone was made from the local repository,
not from GitHub, and the server ran on another port. It was on a machine that already had the packages and the ffmpeg binary in
pnpm's cache, so the downloads themselves were not exercised. The command
that makes `note.webm` was run too. The rest of parts 2 and 3 was not re-run
from scratch for this README: it describes how the existing project was set
up, and no second Supabase project was created to prove it.
