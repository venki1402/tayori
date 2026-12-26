# Tayori (working name): project doc and Claude Code build guide

Dec 26, 2026 · @Venkatesh Alampally

## Summary

Tayori turns a group’s daily voice notes into a short radio show. Each member records one note in their own language. Every morning an AI host stitches the notes into a two to three minute episode, and each member hears it in the language they chose.

- **Who it is for:** any small group that wants to stay in touch without a meeting or a long chat thread. Families and friend groups first, then teams (as a standup replacement) and online communities.
- **Hackathon:** Sarvam AI Year-End Hackathon, Dec 25 to 30, online. Main track: Call Family More, whose brief covers family and friends. Teams and Slack are shown as a second mode.
- **Builder:** solo, with Claude Code doing the implementation.
- **Name:** Tayori is a working name (Japanese for news or word from someone). Alternatives are listed under open questions.

## Product

The product is one daily loop: speak once, listen once. Everything else exists to make that loop worth repeating.

### Core loop

1. **Create a group.** Pick a type (family, friends, team, community), name it, and share an invite link.
2. **Set two languages.** Each member picks the language they speak in and the language they listen in. The two can differ.
3. **Record.** Hold to talk, up to 30 seconds. The host’s question of the day is shown as an optional prompt.
4. **Cut-off.** At the group’s cut-off time the day’s notes are locked and the episode is generated.
5. **Listen.** One episode per day at a fixed time, with a transcript in the listener’s language.
6. **Call in.** A member can reply by voice to any segment. The reply airs in the next episode.

### Group types

A group type is a preset: a host persona, a segment list and an optional extra output. The pipeline is identical for all four.

| Type | Host persona | Segments | Extra output |
| --- | --- | --- | --- |
| Family | Warm news anchor | Headlines, shout-out, question of the day, who we missed | Suggestion to call one person |
| Friends | Gossipy neighbour | Headlines, roast of the day, question of the day, who we missed | Shareable clip |
| Team | Crisp presenter | Done, doing, blocked, decisions needed | Text summary posted to Slack |
| Community | Event MC | Top updates, new members, question of the day | Public episode link (opt-in) |

### Show rules

- **Real voices stay in.** The host introduces each item, then a few seconds of the member’s own clip plays. Listeners who do not speak that language hear the host’s translation after it.
- **Nothing is invented.** The script uses only what members said. Jokes are about the content, never made-up facts.
- **No public guesses about mood.** The host does not announce that someone sounded sad. A call suggestion is made only from what a person said outright, such as being unwell.
- **One headline.** Each note gets a newsworthiness score and the top one leads the show.
- **Length cap.** Target 2 to 3 minutes. With many notes, lower-scored ones are shortened to one line each.

### Engagement mechanics

- **Give to get.** Today’s episode unlocks after you have recorded your own note. The setting is per group and on by default for friends and family.
- **Question of the day.** Removes the blank-page problem. Answers become a segment of their own.
- **Call-ins.** Voice replies carry into the next episode, so each episode links to the one before.
- **Group streak.** The streak belongs to the group. It is shown on the group screen and mentioned by the host at milestones.
- **Who we missed.** The host names members who did not post, lightly. A member can pause this for themselves.
- **Fixed time.** One episode a day at the same time builds a habit and keeps cost predictable.
- **Weekly special.** A Sunday best-of built from the week’s top-scored notes.

### Privacy

- Groups are invite-only. Audio and transcripts are visible to group members only.
- A member can delete their own note before cut-off, and their clip from any past episode.
- Community episodes are private unless the group owner turns on a public link.

## Architecture

The system has two paths: a fast one that runs when a note is uploaded, and a scheduled one that builds the episode at cut-off. Both write to one Postgres database, and all Sarvam calls go through one server-side module.

![Diagram: A note is processed on upload, and the show is built at cut-off (Episode pipeline · three stages, six Sarvam calls)](images/chart-a9a61d9876adc929.png)

*The text below describes the image above and may be incomplete or inexact.*

+ Shaded steps call a Sarvam API
+ On upload
  + Record · Browser, 30 s
  + Store audio · Supabase
  + Transcribe · Saaras
  + Gist and clip · Sarvam 105B
  + Score · Prism
  + Order notes · By Prism score
  + Write script · 105B, per language
  + Host speech · Bulbul, cached
  + Save manifest · One per language
+ On listen
  + Load manifest · For the listening language
  + Play in order · Host lines and real clips
  + Transcript on tap · Mayura, cached
  + Supabase holds notes, transcripts, manifests and audio. Every Sarvam call goes through lib/sarvam.
+ Record → Store audio
+ Store audio → Transcribe
+ Transcribe → Gist and clip
+ Gist and clip → Score
+ Order notes → Write script
+ Write script → Host speech
+ Host speech → Save manifest
+ Load manifest → Play in order
+ Play in order → Transcript on tap
+ Score → Order notes: At cut-off
+ Save manifest → Load manifest

Each note is transcribed, summarised and scored as soon as it arrives, so the cut-off job only has to write scripts and generate host speech.

### Stack

| Layer | Choice | Why |
| --- | --- | --- |
| Web app and API | Next.js (App Router), TypeScript | One codebase for screens and server routes |
| UI | Tailwind v4, shadcn/ui, neobrutalism components | The neobrutalism set is built for React and Tailwind v4 on shadcn/ui |
| Database, auth, file storage | Supabase | Postgres with row-level security for group privacy, magic-link sign-in, audio storage |
| Scheduled work | A jobs table in Postgres plus a cron trigger | Simple to inspect and retry; no separate queue service |
| Hosting | Railway (or Vercel for the web app) | Episode generation can run longer than a serverless function allows; decide in phase 0 |
| Sarvam access | `sarvamai` SDK, server side only | The API key never reaches the browser |

### Design decisions

1. **An episode is a manifest, not an audio file.** The manifest is an ordered list of segments: host lines (generated speech) and member clips (original audio with start and end times). The player plays them in sequence. This removes audio stitching from the critical path, lets all language variants share the same member clips, and makes deleting a clip from a past episode a one-row change. A single MP3 is rendered only when something needs a file, such as a Slack post or a shareable clip.
2. **One variant per listening language, not per listener.** A group with members listening in Hindi and Tamil gets two variants. Cost scales with languages, not people.
3. **English gist as the scoring pivot.** Each note gets a one-line English gist. Prism scores the gist, because its documented confidence is lower on Indian-language input than on English.
4. **Scripts are written directly in the listening language.** Sarvam 105B receives the original transcripts and writes the host script in the target language, so there is no separate translation pass for the show.
5. **Notes are capped at 30 seconds.** That is the limit of the synchronous speech-to-text endpoint, and it keeps episodes tight. Longer notes for team groups go through the batch endpoint in a later phase.
6. **One Sarvam wrapper.** Every call goes through `lib/sarvam/`. It logs units and rupee cost to a usage table, caches generated speech by content hash, and has a mock mode that returns fixtures so development does not spend credits.
7. **Every pipeline step is idempotent.** Steps are keyed by group, show date and step name, so a retry never pays twice for the same work.

### Pipeline

When a note is uploaded:

1. Store the audio file and create the note row.
2. Transcribe with Saaras in the original language, with automatic language detection and word timestamps.
3. Ask Sarvam 105B for a one-line English gist and the best 5 to 8 second span to air, chosen from the word timestamps.
4. Ask Prism three questions about the gist in one request: is it safe to air (yes/no), which segment it belongs to (choice), how newsworthy it is (score).

At the group’s cut-off time:

5. Select and order the day’s notes by score. Pick the headline.
6. For each listening language in the group, ask Sarvam 105B for the host script as structured segments.
7. Generate speech for each host line with Bulbul, reusing cached audio where the text and voice match.
8. Save the manifest for each language and mark the episode ready.
9. Notify members. For team groups, also write a text summary and post it to Slack.

When a member listens:

10. The player loads the manifest for that member’s listening language and plays the segments in order.
11. Tapping a clip shows its full transcript in the listener’s language, translated on demand with Mayura and cached.

### Manifest shape

```json
{
  "episode_id": "ep_2026-12-27_grp_abc",
  "lang": "hi-IN",
  "segments": [
    { "type": "host", "audio": "tts/9f2c.mp3", "text": "..." },
    { "type": "clip", "note_id": "n_123", "audio": "notes/n_123.webm", "start": 2.4, "end": 9.1, "speaker": "Papa" },
    { "type": "host", "audio": "tts/77ab.mp3", "text": "..." }
  ]
}
```

### Data model

| Table | Key fields | Purpose |
| --- | --- | --- |
| `profiles` | display name, speak language, listen language, time zone | One row per user |
| `groups` | name, type, cut-off time, time zone, settings, invite code, Slack webhook URL | Group and its preset |
| `memberships` | group, user, role, missed-mention paused | Who is in which group |
| `notes` | group, user, show date, audio path, duration, language, transcript, English gist, score, category, clip start and end, reply-to segment, status | One voice note and everything derived from it |
| `daily_prompts` | group, show date, question text | Question of the day |
| `episodes` | group, show date, status, headline note | One per group per day |
| `episode_variants` | episode, language, manifest (JSON), duration | One per listening language |
| `tts_cache` | content hash, language, voice, audio path, characters | Avoids paying twice for the same line |
| `usage_log` | API, units, cost in rupees, reference | Running credit spend |
| `listens` | episode, user, completed at | Streaks and give-to-get |
| `jobs` | kind, payload, status, attempts | Work queue for the pipeline |

## Sarvam usage and credit budget

Five Sarvam products each do a job the show cannot run without, and a typical episode costs about ₹6.50. Prices are the pay-as-you-go rates from the [Sarvam pricing page](https://docs.sarvam.ai/api/getting-started/pricing.md), read on 26 Dec 2026, excluding GST.

### Which product does what

| Product | Model ID | Job in Tayori | Price | Limit that shapes the design |
| --- | --- | --- | --- | --- |
| [Saaras](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/rest-api.md) | `saaras:v4` | Transcribe each note, detect its language, return word timestamps | ₹0.49 per minute, billed per second | 30 seconds per synchronous request |
| Sarvam 105B | `sarvam-105b` | English gist, clip selection, host script per language, team summary | ₹10 input, ₹25 output per 1M tokens | OpenAI-compatible `/v2` chat API |
| [Sarvam Prism](https://docs.sarvam.ai/api/token-factory/models/sarvam-prism.md) | `sarvam-prism` | Safe-to-air check, segment choice, newsworthiness score | ₹4 per 1M input tokens, output free | Lower confidence on Indian-language input, so it scores the English gist |
| Bulbul | `bulbul:v4-flash` | Host voice in each listening language | ₹2 per 1,000 characters | 2,500 characters per request; 11 languages |
| [Mayura](https://docs.sarvam.ai/api/api-guides-tutorials/text-processing/translation.md) | `mayura:v1` | On-demand transcript of a clip in the listener’s language; question of the day | ₹2 per 1,000 characters | 1,000 characters per request; 11 languages |

Two optional additions, only if each does a real job: Dictate for long team updates (clean text from rambling speech, ₹0.50 per minute), and a Token Factory embedding model to group similar notes in the weekly special.

### Languages

- **Speak in:** any language Saaras transcribes, which the docs give as 22 Indian languages plus English.
- **Listen in:** the 11 languages Bulbul speaks (10 Indian languages plus English). Mayura’s 11 are Bengali, English, Gujarati, Hindi, Kannada, Malayalam, Marathi, Odia, Punjabi, Tamil and Telugu; confirm Bulbul’s list matches before building the language picker.
- Odia uses the code `od-IN` on most APIs and `or-IN` on a few, per the [agent instructions page](https://docs.sarvam.ai/api/developer-tools/build-with-ai.md).

### Cost of one episode

Assumes 5 members, one 30-second note each, 2 listening languages, and about 1,300 characters of host speech per language.

| Step | Usage | Cost |
| --- | --- | --- |
| Transcription | 2.5 minutes of audio | ₹1.23 |
| Gists and two scripts (105B) | about 5,000 input and 1,600 output tokens | ₹0.09 |
| Prism scoring | about 1,500 input tokens | under ₹0.01 |
| Host speech (Bulbul v4 Flash) | 2,600 characters | ₹5.20 |
| **Total** |  | **about ₹6.50** |

Host speech is roughly 80% of the cost and scales with the number of listening languages: each extra language adds about ₹2.60. A showcase episode in 10 languages costs about ₹27. Translating one clip transcript on demand costs about ₹0.60.

### Budget for 1,000 credits

This assumes one credit equals one rupee. The docs state free credits in rupees, but the hackathon grant should be confirmed on the dashboard.

| Bucket | Budget | Covers |
| --- | --- | --- |
| Development and tests | ₹200 | Live smoke tests only; everything else runs in mock mode |
| Seeded demo groups | ₹150 | Three demo groups with a few days of episodes, including one 10-language episode |
| Demo video | ₹100 | Retakes of the recorded walkthrough |
| Live use during judging | ₹350 | Roughly 50 real episodes from visitors and judges |
| Reserve | ₹200 | Mistakes and reruns |

### Guardrails in code

- A daily spend cap in the Sarvam wrapper, set by an environment variable. Past the cap, generation is paused and the app says so.
- Speech cache keyed by text, language and voice.
- A cap of 3 listening languages per group and 10 notes per member per day on the public deployment.
- A `402` response means credits have run out and retrying will not help; a `429` is a rate limit and can be retried with backoff.

### Points this earns

Five products score 10 + 10 + 10 + 5 + 5 = 40 points, and ten working Indian languages score the maximum 20.

## UI and UX direction

The interface takes its structure from Vercel and Notion and its surface from neobrutalism. The two pull in opposite directions (one is quiet, the other loud), so the rule is: restraint decides what is on the screen, neobrutalism decides how it is drawn.

### Principles

- **One primary action per screen.** The group’s home screen shows a single large button whose meaning changes with the day: Record, then Waiting for today’s show, then Play.
- **One accent colour.** A neutral background, black borders and text, and one palette colour reserved for the primary action. Colour is not used for decoration.
- **Type carries the hierarchy.** Two sizes and two weights on most screens. No cards inside cards.
- **Usable by a grandparent.** Minimum 18px body text, touch targets of at least 48px (the record button far larger), a text label on every icon, and no gesture that is not also a visible button. Hold-to-talk has a tap-to-start, tap-to-stop alternative.
- **Languages in their own script.** The picker shows हिन्दी and தமிழ், not Hindi and Tamil. Interface text follows the member’s listening language.
- **Value before sign-up.** An invite link leads to name and languages, then straight to recording. Account details are asked for after the first note.
- **Mobile first.** Designed at 375px wide; desktop is the same column, centred.

### Component library

The [neobrutalism components](https://www.neobrutalism.dev) are styled shadcn/ui components for React and Tailwind v4. A new project is initialised with a palette in one command, per the [installation page](https://www.neobrutalism.dev/docs/installation):

```bash
pnpm dlx shadcn@latest init https://neobrutalism.dev/r/styling/blue.json
```

Components are then added through the shadcn CLI as source files in the repo. Pick the palette in phase 0; the command above uses blue as a placeholder.

### Screens

| Screen | Primary action | Also shows |
| --- | --- | --- |
| Welcome (from invite link) | Continue | Group name, who invited you |
| Set up | Save | Name, speak-in language, listen-in language |
| Group home | Record or Play, by state | Question of the day, group streak, who has posted today |
| Record | Hold to talk | 30-second ring timer, re-record, send |
| Player | Play | Segment list with speaker names, tap a clip for its transcript, reply by voice |
| Group settings | Copy invite link | Members, group type, cut-off time, give-to-get, Slack webhook for team groups |
| Your groups | Open a group | Create group |

### States to design, not just screens

- Recorded, episode not ready yet: show the time it will arrive.
- Episode locked by give-to-get: explain in one line and show the Record button.
- Nobody posted: no episode; the host does not generate an empty show.
- Microphone permission denied: plain instructions for the browser in use.
- Credits exhausted or daily cap reached: say that generation is paused, never a silent failure.

## Build plan

Nothing is cut; the work is ordered so that every phase ends with a deployed app that works end to end. If time runs out, the last deployed phase is the submission.

### Phases

| Phase | Scope | Done when |
| --- | --- | --- |
| 0. Foundations | Public repo, Next.js app, Supabase project, neobrutalism palette, `CLAUDE.md`, Sarvam wrapper with mock mode and usage log, one live transcription call | A recorded clip returns a transcript on the deployed site |
| 1. Thin slice | One hard-coded group, one language: record, transcribe, gist, script, host speech, manifest, player | You can record a note and hear an episode that includes your own voice |
| 2. Groups and languages | Sign-in, create and join by invite link, speak-in and listen-in languages, one variant per listening language, cut-off schedule and jobs table | Two people in different languages each hear the same day’s show in their own |
| 3. The show gets good | Prism scoring, headline, safe-to-air check, clip selection from timestamps, group types with host personas, question of the day | A friends group and a family group sound clearly different, and the best note leads |
| 4. Engagement | Give-to-get, call-ins, group streak, who we missed, on-demand clip transcripts, weekly special | Skipping a day has a visible consequence and a reply airs the next day |
| 5. Teams and polish | Team preset, text summary to Slack by webhook, MP3 render for sharing, interface text in the listening language, all empty and error states, ten languages verified | A team group posts its summary to a Slack channel |
| 6. Ship | Seeded demo groups, README with setup steps, demo video, product feedback form, final submission | Submission is in |

### Calendar

| Day | Phases | Leaderboard stage to claim |
| --- | --- | --- |
| Sat 26 Dec | 0, start 1 | Started (10 points): public repo that calls a Sarvam API |
| Sun 27 Dec | Finish 1, then 2 | Building (30 points): the live link does its main job |
| Mon 28 Dec | 3, start 4 |  |
| Tue 29 Dec | Finish 4, then 5 |  |
| Wed 30 Dec | 6 | Shipped (50 points): README, working link, demo video |

### Every day

- [ ] Commit to the repo (5 points a day)
- [ ] Post about the build (4 points a post, up to 5 a day, counted from 12 AM IST)
- [ ] Send a leaderboard update when a stage changes; reviews take about 3 hours and pause from 12 AM to 8 AM IST
- [ ] Check the usage log against the credit budget

### Once

- [ ] Product feedback form with the registered email (10 points)
- [ ] Watch Discord for the final submission details, due before 30 Dec

## Working with Claude Code

Claude Code pushes back and asks questions when the repo tells it to and when each phase starts with a plan instead of code. Three things make that happen: standing rules in `CLAUDE.md`, four small documents it must keep current, and a fixed loop for every phase.

### Files to keep in the repo

| File | What it holds | Who writes it |
| --- | --- | --- |
| `CLAUDE.md` | Standing rules: how to behave, the stack, commands, guardrails | You, once (text in the next section) |
| `docs/PROJECT.md` | This document, exported as Markdown | You |
| `docs/architecture.md` | How the system works today, with diagrams, updated after every phase | Claude |
| `docs/decisions.md` | Each decision: options considered, choice, reason, date, and any disagreement | Claude, as decisions are made |
| `docs/progress.md` | What is done, what is next, known problems | Claude, at the end of every session |

`progress.md` is what lets a fresh session pick up where the last one stopped, so sessions can stay short.

### The loop for every phase

1. **Plan, no code.** Claude reads the docs, restates the phase in its own words, proposes an approach with at least one alternative it rejected, and lists risks. Use plan mode for this step.
2. **Questions.** Claude asks everything it cannot decide from the docs. You answer; the answers go into `decisions.md`.
3. **Build in small steps.** One working piece at a time, each with a commit. Before creating a file, Claude says in a sentence what the file is for.
4. **Walkthrough.** Claude traces one real request through the code, file by file, and updates `architecture.md`.
5. **Quiz.** Claude asks you three questions about what was just built. Wrong answers are where it explains again.
6. **Review in a fresh session.** A new session with no memory of the build reads the diff and looks for bugs, security gaps and wasted credits. The session that wrote the code is a poor judge of it.
7. **Deploy and test on the live link.** Then update `progress.md`.

### Getting real pushback

- **Give reasons, not only instructions.** “Use polling because I want to avoid websockets on Railway” can be challenged; “use polling” cannot.
- **Ask for the case against.** Before accepting a plan, ask what the strongest argument against it is, and what it would do with twice the time.
- **Treat instant agreement as a warning.** If you push back and it folds at once, ask whether it changed its mind because of your argument or because you insisted.
- **Let it overrule you on facts.** API limits, prices and library behaviour come from the docs, not from memory, yours or its own. The Sarvam docs server is connected for this reason.
- **Disagree and commit, in writing.** When you overrule it, the disagreement is logged in `decisions.md` with what would prove either side right.

### Understanding what gets built

- Read every plan before approving it. This is where most of the learning happens.
- Keep one phase to one session; clear the context between phases.
- When something is unclear, ask for the explanation at the level of one request’s journey, not a list of files.
- Run the app yourself after every phase. Do not rely on a report that it works.

## CLAUDE.md

Save this as `CLAUDE.md` in the repo root before the first session. Claude Code reads it at the start of every session, so it is where the pushback and ask-first behaviour is set. The Commands section is filled in during phase 0.

```text
# Tayori

Tayori turns a group's daily voice notes into a short multilingual radio
show. The full spec is docs/PROJECT.md. At the start of every session, read
docs/PROJECT.md and docs/progress.md before doing anything else.

## Who you are working with

I am a solo developer building this for the Sarvam AI hackathon (deadline
30 Dec 2026). I want to understand the architecture, not only receive
working code. I would much rather be told I am wrong than be agreed with.

## How to work with me

- Disagree first. If I ask for something you think is a mistake (wrong for
  the architecture, insecure, wasteful of credits, or more complex than the
  problem needs), say so and explain why before doing anything. If I still
  want it, do it and record the disagreement in docs/decisions.md.
- Ask instead of assuming. When a choice depends on my preference, on
  product intent, or on anything the docs do not settle, stop and ask.
  Batch your questions and give your recommended answer with each one.
  Anything you can check yourself (docs, code, a command), check instead
  of asking.
- Plan before code. For any change that touches more than one file, write
  a short plan and wait for my approval.
- Explain as you build. Before creating a file, say in one sentence what
  it is for. At the end of a phase, walk me through one request end to end.
- Report honestly. Say what you skipped, what failed and what you could
  not verify. Never call something working unless you ran it.
- Commit after each working step with a plain message. Push at the end of
  the session once I confirm.

## Facts come from the docs

Sarvam's APIs change often and your memory of them is probably out of date.
Before writing or changing any Sarvam call, check the docs through the
sarvam-docs MCP server, or start from https://docs.sarvam.ai/api/llms.txt.
Do the same for neobrutalism components and Supabase.

Checked on 26 Dec 2026 (re-verify before relying on them):
- Auth header: api-subscription-key. Key lives in SARVAM_API_KEY, server
  side only.
- Models: saaras:v4, bulbul:v4-flash, sarvam-105b, sarvam-prism, mayura:v1.
  Always set the model explicitly.
- Speech to text: POST https://api.sarvam.ai/speech-to-text, 30 seconds
  max per request, omit language_code to auto-detect, use
  timestamp_granularity for timestamps.
- Prism: POST https://api.sarvam.ai/v2/systemone, question types noul,
  choice and score. Generation parameters are rejected.
- Text to speech: 2,500 characters per REST request, audio returned as
  base64.
- Translate: POST https://api.sarvam.ai/translate, mayura:v1 takes 1,000
  characters per request.
- 402 means credits are exhausted (do not retry). 429 is a rate limit
  (retry with backoff).

## Credits are scarce

The whole project has about 1,000 rupees of Sarvam credits.

- All Sarvam calls go through lib/sarvam/. Nothing else imports the SDK.
- SARVAM_MOCK=1 is the default in development and in tests, and returns
  fixtures. Ask before running anything live and say roughly what it costs.
- Every live call writes a row to usage_log.
- Cache generated speech by a hash of text, language and voice.
- Never put a live call inside a loop, a test or a retry without a cap.

## Stack

Next.js (App Router), TypeScript in strict mode, Tailwind v4, shadcn/ui
with neobrutalism components, Supabase (Postgres, Auth, Storage, row-level
security), pnpm.

## Guardrails

- Row-level security on every table. A member reads only their own groups'
  data. There is a test that proves it.
- Secrets live in environment variables. Never commit .env files. Never
  log transcripts or audio URLs.
- Schema changes happen only through migration files.
- Pipeline steps are idempotent: keyed by group, show date and step.
- UI: one primary action per screen, designed at 375px first, touch
  targets at least 48px. See the UI section of docs/PROJECT.md.

## Docs you maintain

- docs/architecture.md: how the system works now. Update after each phase.
- docs/decisions.md: one entry per decision with options, choice, reason
  and date.
- docs/progress.md: done, next, known problems. Update before the session
  ends.

## Commands

(Fill in during phase 0: dev, test, lint, typecheck, migrate, deploy.)
```

## Prompts

Eight prompts cover the whole build: two to start, one reusable template for phases 1 to 5, and five for teaching, review, challenge, wrap-up and shipping. Replace `{N}` and `{name}` with the phase number and name.

### Before the first prompt

1. Create a public GitHub repo and clone it.
2. Save the `CLAUDE.md` text above in the repo root.
3. Export this document as Markdown and save it as `docs/PROJECT.md`.
4. Connect the Sarvam docs so Claude Code can look things up:

   ```bash
   claude mcp add --transport http sarvam-docs https://docs.sarvam.ai/_mcp/server
   ```
5. Put the Sarvam key in `.env.local` as `SARVAM_API_KEY` and make sure `.env*` is in `.gitignore`.

### 1. Orient and challenge (no code)

```text
Read CLAUDE.md and docs/PROJECT.md. Do not write any code in this session.

I want three things back:

1. Your understanding of the product and the architecture in about ten
   sentences, so I can check we mean the same thing.

2. The three decisions in the architecture that you think are most likely
   to be wrong or to hurt us in the next four days, and what you would do
   instead. Check the Sarvam docs through the sarvam-docs MCP server before
   claiming anything about the APIs. The limits and prices in PROJECT.md
   were read on 26 Dec and may have been misread, so verify the ones the
   design depends on.

3. Every question you need answered before phase 0, each with your
   recommended answer. At minimum cover: hosting (Railway or Vercel), how
   sign-in should work for someone arriving from an invite link, the colour
   palette, the cut-off and episode times, and what accounts I already have
   set up (Supabase, GitHub, hosting).

After I answer, create docs/decisions.md with those decisions and
docs/progress.md with the phase list.
```

### 2. Phase 0: foundations

```text
Build phase 0 from docs/PROJECT.md. Start with a plan and wait for my
go-ahead.

The phase is done when a clip I record on the deployed site comes back as
a transcript. Along the way:

- Scaffold the app and initialise the neobrutalism palette we chose.
- Build lib/sarvam/ first: mock mode on by default, a usage_log write on
  every live call, and the daily spend cap. Show me the wrapper's interface
  before you implement it, because every later phase depends on it.
- Create the Supabase schema as migrations, with row-level security from
  the start.
- Make exactly one live Sarvam call in this phase (the transcription smoke
  test) and tell me what it cost.
- Fill in the Commands section of CLAUDE.md.

When it works locally, walk me through deployment step by step instead of
doing it silently. I want to know where each secret lives.
```

### 3. Phase template (phases 1 to 5)

```text
Start phase {N} ({name}) from docs/PROJECT.md. Read docs/progress.md and
docs/architecture.md first.

Step 1, plan only. Restate what this phase adds and what "done" means.
Describe your approach and one alternative you rejected, with the reason.
List what could go wrong. Estimate the live Sarvam spend for testing. Then
ask me your questions, each with a recommended answer. Stop there.

Step 2, after I approve. Build in small steps, commit after each working
one, and tell me in a sentence what each new file is for. Stay in mock mode
unless I approve a live run.

Step 3, when done. Run the tests and the app yourself. Tell me exactly what
you verified and what you could not. Update architecture.md and
progress.md. Give me a three-step manual test to run on my phone.

If anything I asked for earlier now looks like a mistake, say so before
building on top of it.
```

Add the matching line below to the template for each phase:

| Phase | Add to the template |
| --- | --- |
| 1. Thin slice | The host’s script prompt is the product. Show me the prompt and three sample scripts generated from fixture notes before wiring up speech. The host may only use what is in the notes. |
| 2. Groups and languages | Before coding, explain how row-level security stops a member of one group reading another group’s notes, and how the cut-off job avoids running twice. |
| 3. The show gets good | Send all three Prism questions in one request. Show me real Prism output for ten fixture gists, probabilities included, and agree the thresholds with me before using them. |
| 4. Engagement | For give-to-get and the group streak, write the exact rules as a table of cases (time zones, late notes, deleted notes) and get my sign-off before coding. |
| 5. Teams and polish | Slack is outbound only: one webhook URL per team group. Rendering an MP3 needs ffmpeg, so tell me how that affects hosting before you add it. |

### 4. Walkthrough and quiz

```text
Phase {N} is built. Teach it to me.

1. Pick the most important user action from this phase and trace it
   through the code: each file it touches, in order, what happens there
   and why it is built that way. Keep it to what I need to hold in my head.

2. Draw the updated data flow as a Mermaid diagram in docs/architecture.md.

3. Ask me three questions, one at a time, that I can only answer if I
   understood the design (not trivia about file names). If I get one
   wrong, explain that part again in a different way.
```

### 5. Review in a fresh session

```text
You did not write this code. Review everything changed since the tag
phase-{N-1} (git diff phase-{N-1}..HEAD) against CLAUDE.md and
docs/PROJECT.md.

Look for, in this order:
- ways one group's data could reach another group
- ways the app could spend Sarvam credits without a cap, or twice for the
  same work
- pipeline steps that are not safe to retry
- behaviour that differs from PROJECT.md
- code that is more complicated than it needs to be

For each finding give the file and line, what goes wrong and when, and how
sure you are. Do not fix anything yet. If you find nothing serious, say so
plainly instead of padding the list.
```

### 6. Challenge me

Use this whenever Claude agrees too quickly, or before any decision that is hard to undo.

```text
Before you do what I just asked: give me the strongest case against it,
what it costs us later, and what you would do instead. If you still think
my way is fine after that, say so and go ahead.
```

### 7. End of session

```text
We are stopping here.

- Update docs/progress.md: what is done, what is half done and in what
  state, what is next, and known problems.
- Add today's decisions to docs/decisions.md.
- Run tests, lint and typecheck and tell me the results.
- Tell me today's Sarvam spend from usage_log.
- Show me the commits you would push. If this session finished a phase,
  tag it phase-{N}.
```

### 8. Phase 6: ship

```text
Phase 6: get this ready for judges, who will spend a few minutes on it.

1. README: what it is in two sentences, links to the live app and the demo
   video, which Sarvam products are used and for what, an architecture
   diagram, and setup steps that work from a clean clone. Run the setup
   steps yourself in a fresh directory to check them.

2. Seed three demo groups (family, friends, team) with realistic notes in
   at least ten languages between them, so a visitor can hear a finished
   episode within seconds, without recording first. Tell me the cost
   before generating anything.

3. Draft a 90-second demo video script: the problem in one line, record a
   note, cut to the episode, switch the listening language, show the team
   summary arriving in Slack.

4. List anything that could embarrass us on the live link: missing error
   states, slow steps, and whatever breaks when credits run out.
```

## Open questions and things to verify

None of these block phase 0, but the first four change cost or design and should be settled on day one.

### To verify

- [ ] Whether one hackathon credit equals one rupee, on the Sarvam dashboard
- [ ] Rate limits on the current plan (dashboard, under Rate Limits); the pricing page does not list them
- [ ] That Bulbul’s 11 languages match Mayura’s 11, and which Bulbul voices suit each host persona
- [ ] Recording on an iPhone early: Safari records MP4 audio and Chrome records WebM; the Saaras docs list both as accepted
- [ ] The final submission time and format, from Discord
- [ ] Whether a commit was made on 25 Dec; the 15-point streak bonus needs all five days

### To decide

- **Hosting.** Railway for everything, or Vercel for the web app with a separate worker.
- **Sign-in.** Magic link by email, phone OTP, or a guest session that is upgraded later.
- **Notifications.** How a member learns the episode is ready. Web push on iPhone needs the app added to the home screen; email is the simple fallback.
- **Episode time.** One fixed time for all groups, or a per-group setting from the start.
- **Consent wording.** Joining a group means your voice clips are played to its members; the welcome screen should say so in one line.
- **Prism thresholds.** What score makes a headline and what probability blocks a note from airing, set from real outputs in phase 3.

### Name

None of these has been checked for domain availability or trademark conflicts.

| Name | Origin | Meaning | Note |
| --- | --- | --- | --- |
| Tayori (便り) | Japanese | News or word from someone | Fits the product most directly; easy to say in Indian languages |
| Koe (声) | Japanese | Voice | Short; a common word, so likely used by other products |
| Kizuna (絆) | Japanese | The bond between people | Describes the outcome, not the mechanism |
| Wa (輪) | Japanese | Circle, ring | Fits groups; very short to search for |
| Pheme (Φήμη) | Greek | Personification of report and rumour | Fits the gossip-host tone; pronunciation is not obvious |
| Iris (Ἶρις) | Greek | Messenger of the gods | Familiar and easy; heavily used as a product name |
| Angelia (Ἀγγελία) | Greek | Spirit of messages and tidings | Distinctive; reads as a personal name |

### Sources

- [Sarvam pricing, credits and rate limits](https://docs.sarvam.ai/api/getting-started/pricing.md)
- [Sarvam speech-to-text REST API](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/rest-api.md)
- [Sarvam Prism](https://docs.sarvam.ai/api/token-factory/models/sarvam-prism.md)
- [Sarvam translation API](https://docs.sarvam.ai/api/api-guides-tutorials/text-processing/translation.md)
- [Sarvam text-to-speech docs index](https://docs.sarvam.ai/api/text-to-speech/llms.txt)
- [Sarvam instructions for AI coding agents](https://docs.sarvam.ai/api/developer-tools/build-with-ai.md)
- [Neobrutalism components](https://www.neobrutalism.dev) and its [installation page](https://www.neobrutalism.dev/docs/installation)
