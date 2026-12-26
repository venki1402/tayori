# Decisions

One entry per decision: options, choice, reason, date. Newest at the bottom.
Entries marked OPEN are waiting on an answer and must not be built on.

## D1. Accounts: personal only (26 Dec 2026)

- Options: reuse the connected work Supabase and Railway accounts; personal
  accounts.
- Choice: personal accounts only, free tiers. No MCP connections to personal
  accounts; Claude works through CLIs and environment variables the developer
  provides.
- Reason: this is a side project and must not touch work infrastructure.

## D2. Commit messages: Conventional Commits (26 Dec 2026)

- Choice: `type: subject` (feat, fix, docs, chore, test, refactor). No AI
  attribution lines.
- Reason: developer preference.

## D3. Palette: blue (26 Dec 2026)

- Choice: neobrutalism `blue.json`, the palette in the install command.
- Reason: developer preference; one accent colour is all the UI rules need.

## D4. Speak-in languages limited to 11 (26 Dec 2026)

- Options: all 22 Saaras languages with auto-detection; the 11 that Bulbul,
  Mayura, Sarvam 105B and Prism all cover.
- Choice: the 11 (hi, bn, ta, te, gu, kn, ml, mr, pa, od, en). The member's
  speak-in language is passed to Saaras as `language_code`. `unknown`
  (auto-detect) is the fallback only.
- Reason: 105B and Prism list 10 Indian languages plus English, so a note in
  any of the other 12 would be transcribed and then summarised and scored by
  models that do not cover it. The Saaras docs also advise passing the
  language when it is known.

## D5. Cut-off and episode time (26 Dec 2026)

- Options: one fixed time for all groups; a per-group setting.
- Choice: a per-group cut-off column and time zone from the first migration,
  default 06:00 Asia/Kolkata, episode built straight after. No settings UI
  for it until phase 5.
- Reason: costs one column now and avoids a migration later. To be revisited
  on usage feedback.

## D6. Notifications: none (26 Dec 2026)

- Choice: no push or email. The group home screen shows when the show
  arrives.
- Reason: web push on iPhone needs a home-screen install, and email needs an
  SMTP provider. Neither earns its time in four days.

## D7. Secrets (26 Dec 2026)

- Choice: `.gitignore` ignores `.env` and `.env.*` except `.env.example`.
  `SARVAM_API_KEY` currently lives in `.env`.

## OPEN

- O1. Auth: Clerk (developer's suggestion) or Supabase anonymous sign-in
  (Claude's recommendation). See the 26 Dec session for the case each way.
- O2. Hosting: Vercel Hobby with ffmpeg bundled and Supabase pg_cron as the
  scheduler (Claude's recommendation), or another free tier.
- O3. Normalise audio at upload with ffmpeg and cut each clip into its own
  file, instead of seeking inside raw browser recordings.
- O4. An owner-only "close today's show now" button that calls the same
  build function as the schedule, and no generic `jobs` table.
- O5. Build order: pull Mayura and ten-language verification into phases 2
  and 3; weekly special, MP3 sharing and Slack are first to drop.
- O6. Sarvam dashboard: credit-to-rupee rate, plan tier, data retention
  period.
