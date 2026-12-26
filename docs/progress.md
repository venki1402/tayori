# Progress

Updated 26 Dec 2026, phase 0 built locally; deployment and the live call remain.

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
| 0. Foundations | Next.js app, Supabase project, palette, Sarvam wrapper with mock mode and usage log, one live transcription | Built and verified locally in mock mode. Not deployed; live call not made |
| 1. Thin slice | One hard-coded group, one language, record to episode | Not started |
| 2. Groups and languages | Sign-in, invites, per-language variants, cut-off schedule | Not started |
| 3. The show gets good | Prism scoring, headline, clip selection, personas, question of the day | Not started |
| 4. Engagement | Give-to-get, call-ins, streak, who we missed, clip transcripts, weekly special | Not started |
| 5. Teams and polish | Team preset, Slack summary, MP3, interface languages, error states | Not started |
| 6. Ship | Demo groups, README, video, submission | Not started |

## Next

1. Done: deployed to Vercel, phone test in mock mode.
2. Developer sets the Sarvam retention period before the live call.
3. Set `SARVAM_MOCK=0` on Vercel, redeploy, make the one live recording
   (at most about ₹0.25). Check the `usage_log` row and the dashboard balance.
4. Phase 1 plan.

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
- Not verified: the live Saaras call. The request shape is unit-tested
  against the documented fields only.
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
- No live Sarvam call has been made. Spend so far: ₹0.

## Corrections to CLAUDE.md facts

- Auto-detect is `language_code="unknown"`. The field is also optional in
  the OpenAPI spec, but the docs name `unknown`.
- Rate limits are documented on their own page: 150 requests a minute for
  speech to text and text to speech, 60 for Sarvam 105B and translate, 120
  for Prism, on pay as you go.
