# Progress

Updated 26 Dec 2026, end of the orientation session.

## Done

- Orientation: PROJECT.md read, Sarvam limits and prices verified against
  the docs, first decisions recorded in decisions.md.
- Git repository initialised with a GitHub remote. `.gitignore` covers all
  env files.

## Phases

| Phase | Scope | Status |
| --- | --- | --- |
| 0. Foundations | Next.js app, Supabase project, palette, Sarvam wrapper with mock mode and usage log, one live transcription | Not started. Blocked on O1, O2 and personal account details |
| 1. Thin slice | One hard-coded group, one language, record to episode | Not started |
| 2. Groups and languages | Sign-in, invites, per-language variants, cut-off schedule | Not started |
| 3. The show gets good | Prism scoring, headline, clip selection, personas, question of the day | Not started |
| 4. Engagement | Give-to-get, call-ins, streak, who we missed, clip transcripts, weekly special | Not started |
| 5. Teams and polish | Team preset, Slack summary, MP3, interface languages, error states | Not started |
| 6. Ship | Demo groups, README, video, submission | Not started |

## Next

1. Developer answers the open items in decisions.md (O1 to O6).
2. Developer creates personal Supabase and hosting accounts and puts the
   keys in `.env.local`.
3. Phone test of recording and clip playback on an iPhone and an Android
   phone, before pipeline code.
4. Phase 0 plan, then build.

## Known problems and things not verified

- The sarvam-docs MCP server is not connected; docs were read from the
  `.md` pages and the OpenAPI spec instead.
- Not verified: seeking inside browser-recorded WebM and MP4, and playing a
  Chrome recording on an iPhone.
- Not verified: how a Bulbul persona built for one language sounds in
  another. Bengali and Gujarati have 3 personas each, Malayalam and Punjabi
  4.
- Not verified: that ffmpeg runs inside a Vercel function within the 250 MB
  bundle limit.
- `sarvamai` on npm is 1.1.25; the docs say the newest Odia, Malayalam,
  Tamil, Telugu and Kannada voice types need 1.1.26.
- Sarvam 105B has reasoning on by default, billed as output tokens, and
  `max_tokens` must be set on `/v2`. The wrapper must set both explicitly.
- pnpm is not installed on this machine; corepack is.
- No live Sarvam call has been made. Spend so far: ₹0.

## Corrections to CLAUDE.md facts

- Auto-detect is `language_code="unknown"`. The field is also optional in
  the OpenAPI spec, but the docs name `unknown`.
- Rate limits are documented on their own page: 150 requests a minute for
  speech to text and text to speech, 60 for Sarvam 105B and translate, 120
  for Prism, on pay as you go.
