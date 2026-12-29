# Progress

Updated 29 Dec 2026. Everything except inbound Slack is merged into `main`, pushed and deployed: earlier shows, the bot posting a team show to Slack, the code review fixes, Hear a demo, the README and the fixes from the walkthrough. Both review migrations are applied. The three demo groups are seeded live.


## 29 Dec, evening: browser test, demo video, submission

- **Browser test on the live site, passed.** A headless Chrome at phone size, fed a spoken Hindi note through a fake microphone: open the family demo, play in English, switch to Tamil, read a clip, give a name, record, send (transcript back in 3 s), close the day (show built in 5 s, the new note as headline), then the team demo and its written summary.
- **Bug found and fixed:** after opening a demo and coming back with the "Tayori" link, the home screen stayed on "Opening the demo…". Checked again on the live site after the deploy.
- **Demo video:** `public/demo.mp4`, served at https://tayori.venki.tech/demo.mp4. Film of that run, caption cards, the real show audio, and narration spoken by Bulbul (`scripts/demo-voiceover.ts`, about ₹3). Nobody has listened to it: frames and loudness were checked, not the sound.
- Not done: the visitor copies made by the test runs were left in place.

## 29 Dec: merge, ship and seed

- Merged into `main`: `feat/archive`, `feat/slack` step 1, `fix/review`,
  `feat/demo`, `feat/readme`. NOT merged: step 2 of Slack (a clip in the
  channel becomes a note), two commits on `feat/slack`, never tried against
  real Slack. Its three tables are in the database and its migration file
  is on `main` so the history matches.
- Decided by the developer: a newcomer is locked like anyone else (D30
  stands); step 2 of Slack stays out of the submission; 12 visitor-built
  shows a day.
- From the walkthrough of 27 Dec, fixed: a silent recording is refused
  before transcription with its own sentence; Listen is the main button on
  the group home when a show is ready; the owner's two buttons wrap; Odia
  dates; a "Tayori" link back to the groups on every screen but the first;
  Play, Pause, Continue, Headline and the seconds unit in Hindi and Tamil
  (written by hand). Not fixed: items 6, 9, 10 and 11 of that report
  (two blue buttons in settings and while replying, settings as the landing
  page after creating, slow checkboxes, small items).
- Interface lines: all ten languages have 150 of 150. Nobody who reads
  them has reviewed the new ones.
- Verified by running on the merge: typecheck, lint, production build, 159
  unit tests, `scripts/e2e-mock.mjs` and `scripts/e2e-demo-mock.mjs`
  against a local mock server, and after the second migration 9 row-level
  security tests.
- Live seed: about ₹48 over five runs (estimate was ₹72). Two runs stopped
  on a Supabase request that timed out and were resumed. Prism withheld two
  notes (a joke about a boring boss, a stand-up note about a crash after
  payment); both were reworded in `scripts/demo-content.ts`.
- Checked on the live site as a new visitor, by script: each of the three
  demos opens (0.4 to 2.4 s), the newest show plays in English, and the
  family's also in Hindi and Telugu; the first host line downloads; two
  earlier shows are listed; the team show carries its written summary.
- Not verified: any of this in a browser or on a phone; what the shows
  sound like; the other eight languages of the family show beyond being
  built; a visitor recording into a copy on the live site.
- Seen in the seeded shows: the Hindi host writes Arnab's name wrongly, and
  the Hindi and Telugu hosts say the family is "coming" to Chennai where
  English says "going".
- Spend so far: ₹115.65 of roughly ₹1,000 (₹49.45 on 29 Dec).

## Hear a demo (`feat/demo`, 27 Dec)

Built: `scripts/seed-demo.ts` and `scripts/demo-content.ts` (three template
groups, 36 notes in 11 languages), `lib/server/demo.ts` (a private copy per
visitor), `POST /api/demo`, the home page section, "Listen in" on the play
screen for copies, and the name question before a guest's first note. D31.

Verified by running, all in mock mode:
- 149 unit tests pass, 9 of them new (`tests/unit/demo.test.ts`). The 10
  dictionary coverage tests fail as they do on `main`: the 11 lines the
  archive and Slack branches added are still untranslated. The 13 lines
  this branch added are in all ten languages.
- Lint, typecheck and a production build.
- `scripts/seed-demo.ts` twice: the first run made 36 notes and 9 shows in
  86 s, the second changed nothing in 6 s. `--delete` listed, then removed,
  everything; no demo group or seeded person is left in the database.
- `scripts/e2e-demo-mock.mjs` against a local server: 34 checks. One tap
  gives a copy in 0.8 s and its show in 0.3 s; listening needs no note; the
  language switch; another visitor is refused; 3 notes then a refusal; the
  visitor closes the show and is in it; one language; 2 builds then a
  refusal; the schedule leaves an overdue copy alone; the template is
  untouched.
- Stopping and carrying on, by breaking the mock data: a show marked
  failed with 4 of its 11 languages removed and its build count at the
  limit was finished by building only those 4 (the other 7 kept their
  timestamps); a note marked withheld stopped its group before any show
  was built, and `--redo-notes` remade that one note and nothing else.
- `scripts/e2e-mock.mjs` still passes on this branch.
- Migration `20261227100000_demo.sql` is applied to the database.

NOT verified:
- Any of the new screens in a browser or on a phone.
- Anything live: the seed, how the 12 member voices sound, whether Saaras
  hears each written note as its language, what the shows sound like.
- The wording of the notes and of the 13 interface lines, by a speaker.
- That the schedule skips a template: by reading the query only (their
  dates are also outside its three-day lookback). Skipping a copy is checked.
- That the live seed costs what is estimated. The script says ₹72; expect
  ₹65 to ₹75. Host lines averaged 162 characters on 27 Dec.
- `pnpm test:rls` was not run (it passes only after the review's second
  migration). The copy adds no policy; it relies on the membership rule.

To ship, after `main` is pushed and deployed with the review steps below:
1. Merge `feat/demo` into `main`, push, wait for the deploy. Until then the
   home page shows no demo section: it lists only templates marked ready.
2. Developer: read the Telugu and Hindi notes in `scripts/demo-content.ts`
   (English beside each), and click through one copy in mock mode.
3. Raise `SARVAM_DAILY_CAP_INR` on Vercel for seeding day: the seed and
   the site count the same `usage_log`, and ₹72 is more than the ₹50 cap.
4. `ALLOW_LIVE_SPEND=1 pnpm dlx tsx scripts/seed-demo.ts --live --cap=150`.
   About ₹72, stops at ₹90. If it stops, run it again; it carries on.
   It needs `20261228010000_usage_total.sql` in the database first: every
   live call sums the day's spend with that function, and fails before
   spending anything without it.
5. A visitor's own show costs about ₹3 (one note) to ₹4.50 (three), not
   the ₹2.40 the limit of 25 a day was agreed on. 25 is ₹80 to ₹110 a
   day; the ₹50 cap stops it first. Decide whether to lower
   `DEMO_BUILDS_PER_DAY` (12 is about ₹40 to ₹55).

Known problems:
- The demo migration is in the database but its file is only on
  `feat/demo`. Until this branch is merged, `supabase db push` from `main`
  meets a remote version with no local file, as it already does for
  `20261227090000`: copy the file in for the push, or merge first.
- Before step 1 is deployed, the deployed schedule does not know about
  copies. A copy left in the database overnight has waiting notes dated the
  next day, and the 06:00 run would build it LIVE. After any local mock
  test, run `pnpm dlx tsx scripts/seed-demo.ts --delete --yes` the same day.
- A friend invited into a copy gets the show in the owner's language only.
- Copies are never removed on their own. `--delete --live` removes the
  live templates and every copy; there is no command for copies alone.
- The friends' and team's shows fall back to another language for a visitor
  outside English, Hindi and Telugu, with a line saying so.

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

## Two-way Slack (branch `feat/slack`, 27 Dec)

Step 1, built, NOT yet seen in a real channel: when a team show is built
the bot uploads the show MP3 with the summary to the group's channel (D29).

- Verified by running: typecheck, lint, 139 unit tests (Slack calls with
  `fetch` replaced), 7 row-level security tests, production build, and
  `scripts/e2e-mock.mjs` (76 checks) against a local mock server. The
  script's made-up channels were refused by the real Slack API, the show
  was still built, in the channel's language too, and nothing was recorded
  as posted.
- Verified in a real channel (27 Dec, `scripts/slack-post-check.mjs`, mock
  show, no Sarvam cost): the bot's "connected" line, then one message with
  `tayori-2026-12-28.mp3` (131 KB, 10.9 s, shown by Slack as audio) and
  the summary as its text. Read back through the Slack API. Build and post
  took 4.5 s. The token now has `files:write`.
- Not verified: how it looks and plays in the Slack app (nobody has
  looked), a live show with real speech, and the settings screen in a
  browser. The test summary had no `&` or `<`, so escaping in a file
  comment is still unchecked.
- For step 2: the bot's own upload comes back as a message with no
  subtype, a `bot_id`, and a file with `media_display_type` "audio". The
  filter must use `bot_id`, not the subtype.
- The four new interface lines and two error lines exist in English only;
  the other ten languages fall back to English until `scripts/gen-i18n.ts`
  is run (live, about ₹1).
- `e2e-mock` failed once on "a second run finds nothing to do for it" and
  passed on the rerun. Cause not proven; the likely one is another group's
  show falling due in the shared database during the run.
- Migration `20261227080000_slack_channel.sql` is applied to the database.
  The deployed app on `main` ignores the two new columns.
- `e2e-mock` now calls the real Slack API with made-up channel IDs. Once
  the token has `files:write`, each run uploads a few seconds of mock
  audio to Slack, which Slack discards because the channel does not exist.
- If Slack does not answer the last upload call, the show counts as
  posted and no text is sent, so a rare show may be missing from the
  channel rather than appear twice.
- To check on the first real post: `&` and `<` in a summary are escaped
  for Slack; the docs do not say whether a file comment reads that
  escaping, so they could show as `&amp;`.
- `feat/archive` changes the same MP3 route and `lib/server/show.ts`; the
  merge will conflict there.
- This branch is one commit behind `main` (942c7ca).
- Next: `SLACK_BOT_TOKEN` on Vercel before this reaches `main`; connect
  the real team group's channel in settings; then a go or no-go on step 2
  (a clip in the channel becomes a note).

## Phases

| Phase | Scope | Status |
| --- | --- | --- |
| 0. Foundations | Next.js app, Supabase project, palette, Sarvam wrapper with mock mode and usage log, one live transcription | Done. Deployed at tayori.venki.tech; one live transcription made |
| 1. Thin slice | One hard-coded group, one language, record to episode | Done. Recorded on two phones and played, in Telugu and English |
| 2. Groups and languages | Sign-in, invites, per-language variants, cut-off schedule, clip translation | Done. Two phones in Telugu and English heard the same show in their own language; a show built itself on schedule |
| 3. The show gets good | Prism scoring, headline, clip selection, personas, question of the day | Done. Verified live on the deployed site by `scripts/e2e-live.ts` (30 checks, three languages). No person has listened to the result yet |
| 4. Engagement | Give-to-get, call-ins, streak, who we missed, clip transcripts | Done, except the weekly special (dropped, D26). Verified live by `scripts/e2e-live-engagement.ts`. No person has used the new screens yet |
| 5. Teams and polish | Team preset, Slack summary, MP3, interface languages, error states | Built. All 11 languages verified live by `scripts/e2e-live-languages.ts` (see `docs/languages.md`). Done: on 27 Dec the developer's team group posted its summary to a Slack channel (built 3 times, posted once). No screen besides that path has been checked in a browser since the rewrite |
| 6. Ship | Demo groups, README, video, submission | Demo groups seeded and live, README on `main`. The video and the submission are the developer's and are not done |

## Next

1. Developer: open the live site on a phone, tap each demo, listen, switch
   "Listen in", record a note and close the show.
2. Developer: record the video from `docs/demo-script.md` and put its link
   in `README.md`.
3. Developer: final submission (format and time from Discord), the
   leaderboard update for "Shipped", the product feedback form.
4. After the hackathon: step 2 of Slack; regenerate the Slack webhook;
   delete "Test family"; API data retention on the Sarvam dashboard.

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
- Phase 2, verified by running: 63 unit tests, 6 row-level security tests
  (now including clip translations), lint, typecheck, build, and
  `scripts/e2e-mock.mjs` (40 checks: sign-in, profile, create, invite, join,
  an outsider refused everywhere, notes, close, a show per language, clip
  text, late note to the next show, remake, scheduled build). Live, text
  only: Mayura into 9 languages and back from Telugu, one Bulbul line in
  each of 9 languages.
- Phase 2, not verified: any screen in a browser; anonymous sign-in (it is
  switched off on the project); a live build in a third language; the
  scheduler building a real show (it fires and reaches the app, which
  answers 401 until `CRON_SECRET` is set on Vercel).
- Verified live on 26 Dec: anonymous sign-in, create, invite, join on a
  second phone, a two-language show closed by the owner (20 s to build),
  and a show built by the scheduler at its 22:45 cut-off (started 3 s after
  the minute, ready 22 s later).
- Phase 3, verified by running: 75 unit tests, 7 row-level security tests
  (a withheld note is hidden from group-mates), lint, typecheck, build, and
  the end-to-end script (51 checks). Live with text only: Prism on 10
  sample notes, scripts in the three personas (4 of 4 valid first time),
  question translation in two modes, one Hindi friends voice line.
- Phase 3, not verified: Prism on a real recorded note; a real show ordered
  by score; how the personas sound when spoken; the home screen showing the
  question; a real note being withheld.
- Live run on 27 Dec (`scripts/e2e-live.ts`, ₹10.50): spoken notes made
  with Bulbul in Telugu, English and Hindi went through the deployed site as
  three anonymous members. Checked: language detection, word timing, Prism
  ranking (84 > 53 > 12), a note reading an OTP and card number withheld
  and hidden from others, clip lengths and sentence endings, a show per
  language with the news as headline, every English segment audible, clip
  text translated and cached, friends show with different voices, late
  notes moving to the next show. Build times: 31 s and 26 s.
- Still not verified by anyone: what the shows sound like, and every screen
  added in phase 3 in a browser.
- Sending a note took 13 to 16 s; after moving functions to Mumbai and
  running steps in parallel it takes 2.8 s (D25). Builds were not re-timed.
- Phase 4 live run (27 Dec, ₹5.10): two consecutive shows in one group. A
  member who gave nothing got no audio and was named by the host; a voice
  reply aired the next day introduced as an answer; the streak carried over
  and the host celebrated day three; sending a note unlocked the show.
- Timings after the region fix: a note 1.2 to 2.4 s; a show of 2 notes in 2
  languages 5 s (before: 3 notes in 3 languages took 26 to 31 s).
- Spend so far: about ₹31.50.
- Phase 5, verified by running: typecheck, lint, 126 unit tests, 7
  row-level security tests, and `scripts/e2e-mock.mjs` (team summary, Slack
  address rules, MP3 route, error codes).
- Phase 5 live run (27 Dec, ₹18.84): for each of the 11 languages a spoken
  note was understood with every word timed, given a gist, a score and a
  clip; a show was built with the host in that language and audible; a clip
  in another language was read back in it; the question of the day was in
  it. Builds of three languages took 6 to 9 s. Results in
  `docs/languages.md`.
- An earlier attempt at that run hung and was killed, after spending about
  ₹4 on ten notes.
- Phase 5, not verified: any screen in a browser; a real Slack post; a
  live team show and its summary; the MP3 file on the live site; the
  wording of the ten generated interface languages.
- Spend after phase 5: about ₹56. 27 Dec alone reached the ₹50 daily cap,
  so no more live calls work until midnight IST.

- Earlier shows, verified by running: typecheck, lint, build, 136 unit
  tests, 8 row-level security tests (pre-join shows hidden, the grace show
  and later ones visible, variants and listens follow), and
  `scripts/e2e-mock.mjs` with 16 new checks (list, lock on the latest by
  date, an earlier show open to a member who gave nothing, MP3 by date,
  newcomer boundary, bad dates, outsider). Both new pages answer 200.
- Earlier shows, not verified: any screen in a browser; the deployed site;
  the wording of the new lines in the other languages.
- Dictionary run on 28 Dec (15 calls, ₹0.07): 42 of 50 new lines written,
  no existing line changed. Nobody who reads these languages has reviewed
  them. Spend so far: about ₹56.
- The archive migration was first applied under version `20261227060000`,
  which another branch also uses; the history was repaired to
  `20261227070000`. The database itself was changed once.
- `scripts/e2e-mock.mjs` assumes port 3111 is the server you started. If
  another worktree's server holds the port, it tests that one instead.
- Merged locally into `main` on 27 Dec, NOT pushed: `feat/archive`,
  `feat/slack`, then `fix/review` (D30). Verified by running on the merge:
  lint, typecheck, a production build, unit tests (140 pass; the 10
  dictionary coverage tests fail, see next line), and
  `scripts/e2e-mock.mjs` against the merged build (all passed: lock,
  newcomer, clip text, earlier shows, Slack rules, schedule). NOT run:
  `pnpm test:rls`, anything live.
- The dictionary tests fail on the merge: the two feature branches added 11
  English lines between them, so each of the ten languages covers 92%, under
  the 95% the test asks for. Fixed by regenerating
  (`ALLOW_LIVE_SPEND=1 pnpm dlx tsx scripts/gen-i18n.ts`, live, about ₹1).
- To ship, in this order, so nothing is broken in between:
  1. `supabase db push` with only `20261228010000_usage_total.sql` present
     (move `20261228020000_lock_show_content.sql` aside for this push). It
     only adds a function.
  2. Push `main` and wait for the deploy.
  3. Put the second file back and `supabase db push` again. It takes show
     content out of members' direct reach; the old code would break on it.
  4. `pnpm test:rls` (it passes only after step 3).
  The database also has `20261227090000` (inbound Slack, from the
  `feat/slack` worktree, not committed anywhere yet), so a push from `main`
  needs that file present or `--include-all`.
- Newcomers: the latest show is now locked for someone who has just joined,
  until they send a note (D30 reverses the newcomer part of D26 and D28).
  Demo groups for judges need give-to-get switched off.
- Stuck builds: the scheduler retries a dead build once. A second death, or
  a remake that dies, still stays "building" until the owner rebuilds.
- Not verified: that Postgres accepts the column grants together with the
  policies on `notes` and `episodes`. Every column the policies and the
  routes use is granted, but it has not been run.
- README setup check (27 Dec): from a fresh clone with an empty
  `.env.local`, install, typecheck, lint, 126 unit tests, build and a mock
  start all worked, and `/api/health` answered. Not run from scratch: a new
  Supabase project, the migrations, `test:rls`, `e2e-mock` and anything live.
- README placeholders still to fill: the demo video link and a demo group
  invite link. Without the invite, a judge on the live link cannot get in.
- The demo script has not been timed aloud, and its two slots (earlier
  shows, voice notes from Slack) describe features not yet on `main`.
- The README's Mermaid diagram has not been seen rendered on GitHub.

## Corrections to CLAUDE.md facts

- Auto-detect is `language_code="unknown"`. The field is also optional in
  the OpenAPI spec, but the docs name `unknown`.
- Rate limits are documented on their own page: 150 requests a minute for
  speech to text and text to speech, 60 for Sarvam 105B and translate, 120
  for Prism, on pay as you go.
