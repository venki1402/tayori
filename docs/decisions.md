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

## D8. Auth: Supabase anonymous sign-in, not Clerk (26 Dec 2026)

- Options: Clerk; Supabase Auth with anonymous sign-in on the invite link.
- Choice: Supabase. An invite link creates an anonymous session, so a member
  records before giving any account details. Upgrading to an email account
  comes later if time allows.
- Reason: Clerk has no guest session, needs a production domain and DNS, and
  changes row-level security to third-party tokens. Supabase gives the same
  result with one vendor fewer.
- Cost accepted: an anonymous member who clears their browser loses their
  account until upgrade exists. Anonymous sign-ins are limited to 30 an hour
  per IP address.

## D9. Hosting: Vercel Hobby, scheduler in Supabase (26 Dec 2026)

- Options: Railway; Vercel; Cloudflare.
- Choice: Vercel Hobby for the app. Supabase `pg_cron` calls a
  secret-protected endpoint every few minutes to build shows that are due.
- Reason: Vercel Hobby functions run up to 300 seconds; its own cron runs
  only once a day. Cloudflare Workers were not chosen because they are
  believed not to run a native ffmpeg binary (not checked in their docs).
- Not yet verified: ffmpeg inside a Vercel function. Tested in phase 0.
- Domain: the app will move to `tayori.venki.tech` at the end.

## D10. Audio is converted at upload (26 Dec 2026)

- Options: store raw browser recordings and seek inside them from the
  manifest; convert each upload with ffmpeg and cut the clip to its own file.
- Choice: convert at upload to one format, and write the chosen clip as its
  own file. The manifest points at whole files.
- Reason: browsers record different formats (WebM in Chrome, MP4 in Safari)
  and seeking inside them is unreliable across phones.
- Changes PROJECT.md: clip segments no longer need `start` and `end` to play.

## D11. One build function, two callers, no jobs table (26 Dec 2026)

- Choice: one idempotent "build show" function keyed by group and show date.
  The schedule calls it, and so does an owner-only "close today's show now"
  button with a cap. The generic `jobs` table in PROJECT.md is dropped;
  step state lives on `episodes` and `notes`.
- Reason: a demo cannot wait for 06:00, and a queue nobody else uses is
  unneeded machinery.

## D12. Build order (26 Dec 2026)

- Choice: Mayura clip translation and the ten-language check move into
  phases 2 and 3. Weekly special, MP3 sharing and Slack are first to drop if
  time runs out.
- Reason: languages and five products are where the points are.

## D13. Sarvam account (26 Dec 2026)

- Pay as you go, 1,099 credits on the dashboard. Treated as about ₹1,099
  until the first live call shows how a rupee of usage moves the balance.
- Still to do by the developer: set a data retention period (the default
  keeps data indefinitely).

## D14. Sarvam is called with plain `fetch`, not the `sarvamai` SDK (26 Dec 2026)

- Options: the `sarvamai` SDK (what PROJECT.md says); `fetch` against the
  REST endpoints.
- Choice: `fetch`, inside `lib/sarvam/http.ts` only.
- Reason: the endpoints and fields were verified against the OpenAPI spec,
  the npm SDK (1.1.25) is behind the docs (1.1.26), and one dependency fewer.
- Chosen by Claude during phase 0 without asking; easy to reverse because
  nothing outside `lib/sarvam/` knows which is used.

## D15. Clients only read; all writes go through the server (26 Dec 2026)

- Options: insert and update policies per table; select policies only.
- Choice: row-level security has select policies only. Every write happens
  in a server route using the secret key, after the route has checked who is
  asking. `anon` has no privileges at all.
- Reason: every write here needs server work anyway (ffmpeg, Sarvam, caps),
  and read-only policies are small enough to test fully.

## D16. Temporary passcode on public endpoints (26 Dec 2026)

- Choice: `/api/transcribe` requires the `DEMO_PASSCODE` header until
  sign-in exists in phase 2. The daily cap (`SARVAM_DAILY_CAP_INR`, ₹50)
  is enforced inside the wrapper; with no cap set, live calls are refused.
- Reason: the repo is public and the endpoint spends credits.

## D17. Saaras receives the converted MP3, not the raw recording (26 Dec 2026)

- Choice: the upload is converted to mono MP3 first; that file is stored,
  sent to Saaras, and later cut into clips.
- Reason: word timestamps then refer to the same file the clips are cut
  from, whatever the phone recorded.

## D18. Phase 1 choices (26 Dec 2026)

- Language: Telugu only. Demo group "Demo family" with Venki (owner), Isha
  and Pooja, picked from a list because sign-in does not exist yet.
- A ready show can be rebuilt by force at most 3 times (4 builds per show).
- Live budget for the phase: ₹15, inside the ₹50 daily cap.
- The note pipeline runs inside the upload request. Rejected: running it in
  the background, which needs job state and polling before phase 2 has them.
- Sarvam 105B runs with `reasoning_effort: "none"` and an explicit
  `max_tokens`. Checked live: accepted, answers in about a second.
- The host script is validated before any speech is bought (every note once,
  each clip introduced by the host, length limits), with one retry at most.
  Seen live: one of three scripts failed validation, so the retry is needed.
- Mock speech is stored under a different cache key from real speech, so a
  mock run can never put a tone into a real show.
- Host voice for Telugu: `kavitha_te_conversation`, picked by the developer
  from an audition of three (Kavitha, Pooja, Charan).

## D19. Changes after the first live phone test (26 Dec 2026)

- A note sent after the show is built does not update it. The developer
  chose to leave this: in phase 2 a late note belongs to the next day's
  show. The rebuild button stays as it was.
- Clips: the end moves to the end of a sentence, up to 12 seconds, with
  0.35 s of padding and a fade. Reason: three of four live clips had been
  hard-cut at exactly 8 seconds.
- English is added both ways for the demo: a note says which language it is
  spoken in (Telugu or English), and every show gets a Telugu and an English
  variant. Cost per show roughly doubles to about ₹5.
- A script answer that is not JSON is retried once, like an invalid script.
  Seen live: about one answer in four is unusable.
- English host voice: `simran_en_conversation`, picked by the developer.
- Script model: `sarvam-105b-conversations` for both languages, picked by
  the developer after reading both Telugu scripts. Gists stay on
  `sarvam-105b`.

## D20. The silent clip (26 Dec 2026)

- What happened: the first clip made with the new fade was completely
  silent in the live show. The fade-out was timed on the note's clock, not
  the clip's, so any clip starting later than its own length was muted.
- Cause: `-ss` was passed to ffmpeg after `-i`. Filters then see original
  timestamps. It shipped because the change was not run end to end.
- Fix: seek before `-i`; a test cuts clips from late in a tone and checks
  they are audible; the note pipeline now fails a note whose clip measures
  below -60 dB instead of airing silence.
- The stored clip was re-cut from the stored note. No Sarvam cost.

## D21. Host recaps clips the listener cannot understand (26 Dec 2026)

- Problem: an English listener hears Telugu clips they do not understand.
- Options: the host recaps in the line after the clip; translated text on
  screen (Mayura); dubbing the clip with Bulbul.
- Choice: the host recaps, now. Translated text follows in phase 2. Dubbing
  is rejected because it replaces the member's own voice.
- How: each note carries an instruction for the line after it: recap in at
  most 15 words if the note's language differs from the show's, otherwise
  only react.

## D22. The script is requested as named parts, not a list of segments (26 Dec 2026)

- Before: 105B returned a free list of host and clip segments, with note
  keys. Seen live: about one answer in four unusable, missing
  introductions, an internal label written into a spoken line, and, in
  Telugu, note keys written in Telugu script so nothing matched.
- Now: it returns `greeting`, one `{intro, after}` per note in order, and
  `signoff`. Code assembles the airing order and matches notes by position.
  Lines containing instruction words, note keys or brackets are rejected.
  Up to 3 attempts, about ₹0.03 each.
- Result: 6 of 6 live scripts valid first time (3 Telugu, 3 English). A
  small sample, not a guarantee.
- Side effect: reaction and next introduction are one spoken line, so a
  show of N notes makes N + 1 speech requests per language, not about 2N.

## D23. Phase 2 choices (26 Dec 2026)

- Session: the browser keeps the Supabase session and sends its token as a
  header; every endpoint verifies it. Rejected: cookie sessions with
  middleware, which the app does not need because no page is rendered per
  user on the server.
- Reads go through a Supabase client acting as the member, so row-level
  security decides what they see. Writes use the secret key after the route
  has checked membership or ownership. Storage links are signed by the
  server, only for files named in a manifest the member could read.
- Joining by invite link needs nothing. Creating a group needs the creation
  code (the `DEMO_PASSCODE` variable), at most 3 groups per person.
- All 11 languages are offered. A show is made in its members' listening
  languages, most common first, at most 3. Nine host voices were picked from
  the docs and have not been judged by ear.
- Show dates: a show is named after the date of its cut-off. A note goes to
  the earliest show not yet built, so a note sent after the owner closes
  early lands in the next show.
- Scheduler: `pg_cron` runs every 5 minutes and posts to
  `/api/cron/build-due` through `pg_net`. The app address and secret live in
  Supabase Vault, not in the migration. The endpoint answers at once and
  builds afterwards (`after()`), at most 3 shows per run; anything missed is
  found by the next run. A failed scheduled build is retried once.
- Speech requests go out three at a time.
- Clip text: only the words heard in the clip are translated, on demand,
  with Mayura in `modern-colloquial` mode, cached in `note_translations`.
  Seen live: that mode keeps common English words in Latin script inside
  Indian-language text.
- The phase 1 demo group, its notes and its three placeholder accounts were
  deleted.

## D24. Phase 3 choices (27 Dec 2026)

- Prism judges every note in one request, three questions: fine to play
  (yes/no), kind (choice of news, daily, plan, feeling, fun), newsworthiness
  (5 levels, stored as 0 to 100). It sees the English gist and the original
  words, because a summary can smooth over what makes a note unsafe.
- Unsafe means abuse or slurs, threats, sexual content, or secrets read
  aloud. Bad news, disagreement and mild swearing are fine.
- A note is withheld when Prism's probability that it is fine is below 0.5.
  The plan said "only on a confident not-safe" and a first threshold of
  0.15 was written; on ten live samples a note reading out an OTP and card
  number scored 0.36 and would have aired, while every ordinary note scored
  0.79 or more. 0.5 sits in that gap. Changed by Claude; confirmed by the
  developer on 27 Dec after the live run, where a spoken OTP note was
  withheld and a teasing note aired.
- A withheld note stays out of the show. Only its sender is told. A
  row-level security policy hides it from group-mates, and a test proves it.
- If Prism fails, the note airs with a middle score. A note is never lost
  to a failed judgement.
- Notes air best first; the first is the headline. At most 8 clips, at
  least one from everyone who posted.
- Host personas by group type (family, friends, team) change the script
  prompt. Friends groups also get a second voice in Telugu (Charan), English
  (Deven) and Hindi (Rahul, unheard). The owner can change the type.
- Question of the day: a hand-written list per group type, picked by group
  and date, fixed in `daily_prompts`, translated once per language by Mayura
  in formal mode and shared across groups. Rejected: generating it from
  yesterday's notes, which nobody would review before a family saw it.
- The script validator no longer rejects a colon or the word "clip"; those
  are ordinary speech. It still rejects note keys, JSON punctuation and the
  internal label.

## D25. Functions run in Mumbai (27 Dec 2026)

- Problem: sending a note took 13 to 16 seconds on the live site.
- Cause: Vercel runs functions in Washington DC by default, while Supabase
  is in Mumbai and Sarvam is in India. A note makes about 20 calls to those
  two, each crossing the world twice.
- Fix: `vercel.json` pins functions to `bom1`. Independent note steps also
  run at the same time (store with transcribe, Prism with clip cutting).
- Result, measured live on a 15-second note: 2.8 seconds, of which 2.2 on
  the server. The reply carries per-step timings for diagnosis.

## D26. Phase 4: engagement rules (27 Dec 2026)

Signed off by the developer as tables in the phase 4 plan; implemented as
pure functions in `lib/pipeline/engagement.ts`, one test per table row.

- Weekly special: dropped from this phase. It needs a second kind of
  episode and a show list; revisit after phase 5 if time is left.
- Give-to-get: the latest show is unlocked for a member who sent a note for
  it or since (a withheld or removed note counts, a failed one does not),
  who joined after it was built, or whose group has the setting off. It is
  enforced on the server: a locked member receives no manifest and no audio
  links. On by default; team groups are created with it off.
- Group streak: a show extends the streak when at least half the members
  (rounded up) sent a note; otherwise it resets to 0. A day with no show
  breaks it. The streak, contributor count and member count are stored on
  the episode at build time. Rejected: computing it on the fly, which would
  change when someone joins or a show is remade.
- Who we missed: the host's sign-off names at most two members who sent
  nothing, never someone who opted out, whose note was withheld, or who
  joined less than a day ago.
- Call-ins: a voice reply to a member's clip is an ordinary note with
  `reply_to_note_id`, aired in the next show and introduced as an answer.
  Host lines cannot be replied to.
- The host celebrates the streak at 3, 7, 14, 21, 30, 50 and 100 days.

## D27. Phase 5: teams, Slack, MP3 and interface languages (27 Dec 2026)

- Interface text: dictionaries for ten languages generated once by Sarvam
  105B and checked in, not translated at run time. Rejected: Mayura on each
  page load (slow, costs credits on every visit, and placeholders break).
  Cost of generating: about ₹1. Two Hindi lines were written by hand after
  the model returned them wrong. Nobody who reads these languages has
  reviewed the wording.
- Errors: every endpoint returns a code next to the English text, so the
  message can be shown in the member's language.
- Slack: an incoming webhook pasted by the owner, not a Slack app. Only
  `https://hooks.slack.com/services/...` is accepted, it is stored where no
  browser can read it, and a show posts at most once. Rejected: a Slack app
  with sign-in, which needs review and a workspace install for one message
  a day.
- The team summary is in English whatever the members' languages, because
  a channel has one language and the gists are already English.
- The MP3 file is open to any member who may play the show, and to nobody
  else. It is made on first request and kept.
- Recording stays tap to start, tap to stop; hold-to-record was not built.
- If time had run short, the MP3 file was the first thing to drop.
- The language check (`scripts/e2e-live-languages.ts`) hung on its first
  run on a request that never answered and was killed after 30 minutes. It
  now gives every request two minutes. The second run finished in two
  minutes.

## D28. Earlier shows (27 Dec 2026)

Rules proposed by the developer, challenged in the plan, then signed off as
a table of cases. `lib/pipeline/engagement.ts` holds `canPlay` and
`pickShow`, one test per row; `lib/server/show.ts` applies them.

- Window: the latest show and the 7 before it. A date outside the window
  has no show, so the 7 is a rule and not only what the list displays.
- "Latest" is the ready show first built most recently (`created_at`).
  Before this it was the one touched most recently (`updated_at`), which
  every remake moves: remaking an older show would have made it the latest
  and unlocked the real newest one.
- Give-to-get guards only the latest show; earlier ones are open to every
  member who can see them. Known consequence: a member who never sends a
  note hears every show one day late. Rejected: the phase 4 rule on every
  show (open if you gave for that show or since), which shuts a listen-only
  member out of everything. What would prove this wrong: members who stop
  sending because waiting a day is good enough.
- Join boundary: a member sees shows built since they joined, plus the one
  show that was the latest when they joined. The developer's first rule was
  stricter (nothing from before joining). Changed because it reversed D26,
  left every newcomer with "No show yet", and would have hidden the seeded
  demo shows from a judge who joins by invite. Rejected too: no boundary.
- The boundary is in row-level security for `episodes`, `episode_variants`
  and `listens` (`private.can_see_show`). It does NOT cover `notes` or
  `note_translations`: a member who queries the database directly can still
  read transcripts from before they joined. Closing that would hide "who
  has sent" from newcomers; left open on purpose.
- Give-to-get stays an API rule, as before. A locked member gets no audio
  links from the server but can read the manifest text straight from the
  database. Rejected: one SQL function for the whole rule on the variants
  policy; it would close this, but moves the rule out of `show.ts` and out
  of reach of unit tests, three days before the deadline.
- An earlier show is for listening: no voice reply (it would air days after
  what it answers), no remake, no owner panel.
- The list is its own screen (`/g/<id>/shows`) with one link from the group
  home and one from the play screen, so neither gains a second main action.
- Wording: the group home now says a note can be sent and shows heard at
  any time of day. "Each morning" stays on the first screen and the invite
  page, because the show is still made once a day.
- The migration went to the production database from the branch, before
  the code reached `main`, because the tests need it. With one show of
  grace the old code behaves the same for people already in a group.

## D29. Two-way Slack, step 1: the bot posts the show's audio (27 Dec 2026)

This reverses part of D27 and the "Slack is outbound only" line in
PROJECT.md. Step 2 (a clip in the channel becomes a note) is planned and
not built; it needs its own go-ahead.

- Options: keep the webhook only (text, any workspace); a Slack app with
  OAuth install per workspace; one bot token in the environment for one
  workspace. Chosen: the bot token, next to the webhook. OAuth install is
  more than three days allow. The webhook stays because it is the only
  path that works in a workspace where the bot is not installed.
- A team group is tied to a channel by its ID, pasted by the owner.
  `group_secrets.slack_channel_id` is unique, so a channel belongs to one
  group. The channel is kept only if the bot manages to post a "connected"
  message there. Rejected for now: a code posted in the channel, which
  would also prove the owner is in the channel (about half a day more).
  Known gap: an owner who knows the ID of a free channel the bot is in can
  connect to it without being in that channel.
- One message per show: the MP3 with the summary as its comment. When both
  a channel and a webhook are set, only the channel is used. If the file
  cannot be made or uploaded, the summary goes out as text. A text-only
  fallback counts as posted, so a remake does not add the audio later.
- Uploads use `files.getUploadURLExternal` and
  `files.completeUploadExternal`; `files.upload` is deprecated (Slack docs,
  read 27 Dec). Needs `files:write` and the bot in the channel.
- The channel hears one language, `groups.slack_lang`, English by default.
  It is always built, inside the cap of three, so it can push out a
  members' language and costs one more variant of host speech (about
  ₹2.60 by the PROJECT.md estimate) when no member listens in it.
  Rejected: posting the most common variant, which is free but may be a
  language the channel does not read alongside an English summary.
- Accepted cost to privacy: audio in a channel is heard by everyone in it,
  give-to-get does not apply there, and a clip deleted later stays inside
  a file already uploaded. Team groups have give-to-get off by default.
- Text from members is escaped before it goes to Slack, so a note cannot
  produce `<!channel>`. The webhook path was not changed.
- The migration is numbered after `20261227070000_archive.sql` from the
  `feat/archive` branch, which was already applied to the database. That
  file is not in this branch; it was copied in for the push and removed.

## D30. Fixes from the code review (27 Dec 2026)

A read-only review in a fresh session found the problems below. The
developer approved fixing them.

- Give-to-get is enforced in the database, not only in two routes. Options:
  a policy function that repeats the lock rule in SQL; or take show content
  out of members' grants and read it on the server after the lock check.
  Choice: the second. Reason: the rule stays in one place
  (`lib/server/show.ts`), and the grants are easy to test.
- This reverses one line of D28: "give-to-get stays an API rule". D28
  rejected one SQL function for the whole rule; this is the other way to
  close the same hole. The join boundary of D28 stays in row-level
  security, and `showFor` reads the list of shows as the member for that
  reason.
- Clip text follows the show it aired in: readable by a member who may play
  that show (D28's rules), and always by its sender.
- A member who joins after a show was built is locked like anyone else.
  This changes D26 and the newcomer line of D28: a newcomer still sees the
  latest show, but must send a note to play it. Demo groups meant for
  judges should have give-to-get off. Reason: every member holds the invite link, so a locked
  member could join again as a new anonymous person and listen. Cost: a new
  member must record once before hearing the latest show. What would prove
  this wrong: new members leaving at the lock instead of recording.
- A remake that fails keeps the old show playable.
- The scheduler picks up a build that has been "building" for 5 minutes,
  once.
- Sarvam requests time out after 45 seconds.
- Left as it was, on purpose: a note airs unchecked when Prism cannot be
  reached (D24). The review flagged it; the developer has not changed it.
- Not fixed: a retried build pays for host speech again (the script is
  rewritten, so the speech cache misses); the note and group limits are
  count-then-insert; the scheduler's note query is unpaged; a scheduled
  build that failed twice needs the owner, and the screen has no button
  for it; the live test scripts print gists and clip text.

## D31. Hear a demo: a private copy per visitor (27 Dec 2026)

The developer proposed a shared demo group that each visitor joins, with
their note going into the next show. Challenged in the plan; the developer
approved the alternative ("go ahead" on the plan and its recommendations).

- Options: (a) visitors join one shared group; (b) the same with a guest
  role, a pinned show and a row-level security exception; (c) each visitor
  gets a private copy of a seeded template. Chosen: (c).
- Why not (a): the 13th visitor is refused (`MAX_MEMBERS_PER_GROUP`);
  every visitor counts in the streak, "who we missed" and the group's three
  languages; the next 06:00 build replaces the seeded show with strangers'
  notes; under D28 a newcomer sees one show, not three; and a judge who
  records hears nothing until the next morning.
- What (c) costs: `planCopy` and about 30 inserted rows per copy. No Sarvam
  call. What would prove it wrong: copies piling up faster than
  `seed-demo.ts --delete` is run, or judges wanting to hear each other.
- A visitor's own show is made in one language, theirs, and the schedule
  never builds a copy. Rejected: letting the 06:00 schedule build copies,
  which pays for shows nobody comes back to hear.
- Limits: 3 notes per show and 2 builds per copy; 25 visitor-built shows a
  day across the site; 300 copies a day. The plan priced 25 at about ₹60;
  measured line lengths make it ₹80 to ₹110, above the ₹50 daily cap,
  which therefore stops it first. Lowered to 12 by the developer on 29 Dec. The per-copy numbers
  are bypassed by clearing the browser, so the site-wide ones are the real
  bound.
- The seed runs on the developer's machine and calls `processNote` and
  `buildEpisode` directly. Rejected: sending notes through the deployed
  site as `e2e-live-languages.ts` does, which cannot set a show's date
  (three closes give today, +1 and +2) and caps a show at three languages.
- Template dates are fixed in January 2026, outside the schedule's
  three-day lookback, so even code that does not know about templates will
  not build their waiting notes. Copies are re-dated when they are made.
- The 36 notes are written by hand in their own languages in
  `scripts/demo-content.ts`, not translated by Mayura: free, the same text
  every run so the speech cache makes a second run cost nothing, and less
  stiff. Nobody who speaks most of these languages has read them.
- Languages: the family's newest show in all 11 (asked for: ten); the
  friends' and team's newest in English, Hindi and Telugu; the six earlier
  shows in English only. Estimated ₹72 by the script (₹65 to ₹75). More languages on the
  other shows cost about ₹2.30 each.
- The 13 new interface lines were written by hand in the ten other
  languages instead of regenerating the dictionaries (about ₹1). Not
  reviewed by a speaker.
- The migration is numbered `20261227100000`, before the two review
  migrations that were still waiting for their deploy order, and was pushed
  on its own from a temporary folder holding only applied files plus this
  one. The developer approved the push.

## D32. README and demo script (27 Dec 2026)

- The README follows `docs/decisions.md` and the code where they differ from
  `docs/PROJECT.md`, which is the original spec (hosting, no SDK, no jobs
  table, 11 speak-in languages, tap to record, no weekly special).
- Getting a judge in: a marked placeholder in the README for a demo-group
  invite link, filled in by the developer at submission. Rejected: printing
  the creation code or a real invite in a public repo.
- Testing the setup steps: only the part that needs no accounts was run from
  a fresh clone. Rejected: copying the real `.env.local` into the clone,
  because local mock runs write to the database judges will see.
- The demo script gives 10 seconds each to earlier shows and voice notes
  from Slack, as marked slots, with a rule for where the time goes if a
  branch does not land.
