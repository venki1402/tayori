# Progress

Updated 26 Dec 2026, phase 1 built; waiting on the live phone test.

## Done

- Orientation and decisions D1 to D17.
- Next.js 16 app with the blue neobrutalism palette.
- Record page: tap to record, stops at 28 seconds, send, see the transcript
  and play the converted MP3.
- ffmpeg conversion to MP3 on the server (`ffmpeg-static`).
- Schema migration applied to the `tayori` Supabase project, row-level
  security on every table, private `audio` bucket.
- `lib/sarvam/` with mock mode, daily cap, usage log, and `transcribe`.
- Verified by running: 8 unit tests, 6 row-level security tests against the
  real project, lint, typecheck, production build, and the full request in
  mock mode with curl (401 without passcode, transcript and playable signed
  URL with it, 400 for a 40-second file).

## Phases

| Phase | Scope | Status |
| --- | --- | --- |
| 0. Foundations | Next.js app, Supabase project, palette, Sarvam wrapper with mock mode and usage log, one live transcription | Done. Deployed at tayori.venki.tech; one live transcription made |
| 1. Thin slice | One hard-coded group, one language, record to episode | Built. Verified end to end in mock mode; chat and speech verified live with text. Not yet verified: a real recording through to a played episode |
| 2. Groups and languages | Sign-in, invites, per-language variants, cut-off schedule | Not started |
| 3. The show gets good | Prism scoring, headline, clip selection, personas, question of the day | Not started |
| 4. Engagement | Give-to-get, call-ins, streak, who we missed, clip transcripts, weekly special | Not started |
| 5. Teams and polish | Team preset, Slack summary, MP3, interface languages, error states | Not started |
| 6. Ship | Demo groups, README, video, submission | Not started |

## Next

1. Developer rebuilds today's show (about ₹4, 1 rebuild left) or waits for
   tomorrow's, and listens to both languages with the new script shape.
2. Developer records a new note to hear whether clips now end on a sentence.
3. Phase 2 plan.
4. Still open: API data retention on the Sarvam dashboard (try Organisation
   -> Policy).

## Known problems and things not verified

- The sarvam-docs MCP server is not connected; docs were read from the
  `.md` pages and the OpenAPI spec instead.
- Not verified: seeking inside browser-recorded WebM and MP4, and playing a
  Chrome recording on an iPhone.
- Not verified: how a Bulbul persona built for one language sounds in
  another. Bengali and Gujarati have 3 personas each, Malayalam and Punjabi
  4.
- Verified on the deployed site (tayori-flame.vercel.app, mock mode):
  ffmpeg 7.0.2 runs in the Vercel function; Android Chrome and an iPhone
  both record `audio/webm;codecs=opus`, upload, and get the converted MP3
  back with the right duration (17.6 s and 12.0 s).
- Not confirmed: that the converted MP3 actually played aloud on the
  iPhone. The screenshot shows the player before play was pressed.
- Verified live (26 Dec, 19:31 IST): a 27.9 s Telugu recording on the
  deployed site came back from Saaras with 27 of 27 words timed, and wrote
  one `usage_log` row (28 seconds, ₹0.2287).
- The first migration was pushed empty by mistake, then the history was
  repaired and the real one applied. The project is in the right state.
- `tests/rls` runs against the real project because Docker is not running.
- Two or three test MP3s are in the `audio` bucket under `smoke/`.
- `sarvamai` on npm is 1.1.25; the docs say the newest Odia, Malayalam,
  Tamil, Telugu and Kannada voice types need 1.1.26.
- Sarvam 105B has reasoning on by default, billed as output tokens, and
  `max_tokens` must be set on `/v2`. The wrapper must set both explicitly.
- pnpm is not installed on this machine; corepack is.
- Supabase CLI 3.8.0 is installed and logged in. A project named `tayori`
  exists in Mumbai (ap-south-1); it is not linked to the repo yet.
- Phase 1, verified by running: 34 unit tests, 6 row-level security tests,
  lint, typecheck, build; the whole flow with curl in mock mode (two notes,
  build, second build reused, signed links play); live with text only: one
  gist, three scripts, three voices.
- Phase 1, not verified: the screens in a browser, playback moving from one
  segment to the next on an iPhone, a real Telugu note through gist and
  clip, how long a full live build takes.
- Local mock runs write to the production database; clean up with
  `node scripts/reset-today.mjs`.
- After the first phone test: the iPhone moves between segments on its
  own. The English variant, speak-in choice and new clip logic were NOT run
  end to end locally, because today's real notes are in the shared
  database. Covered by unit tests, typecheck and build only.
- Second phone test: English note, rebuild and English show all worked,
  except that the new clip was silent (fixed, D20). A two-language build of
  5 notes took about 85 seconds, nearly all of it speech requests made one
  after another.
- Not verified end to end: the new script shape, the recap rule and the
  sentence-end clips inside a real build. Scripts were checked live as text
  (6 of 6 valid); no speech was generated from them.
- Spend so far: ₹7.73.

## Corrections to CLAUDE.md facts

- Auto-detect is `language_code="unknown"`. The field is also optional in
  the OpenAPI spec, but the docs name `unknown`.
- Rate limits are documented on their own page: 150 requests a minute for
  speech to text and text to speech, 60 for Sarvam 105B and translate, 120
  for Prism, on pay as you go.
