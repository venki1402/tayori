# Demo video script (90 seconds)

Draft, 27 Dec 2026. Two beats are slots for features still on their own
branches: earlier shows (`feat/archive`) and voice notes sent from Slack
(`feat/slack`). They are marked SLOT A and SLOT B. Do not record them until
the branch is merged and working on the live site; "If a slot is empty"
below says where the time goes instead.

The voiceover is about 155 words, with 17 seconds left silent so the show
itself is heard. That is a brisk pace. Read it against a timer before
recording, and cut words, not beats.

## Script

| Time | Length | On screen | Voiceover |
| --- | --- | --- | --- |
| 0:00–0:08 | 8 s | A family chat full of unplayed voice notes, then the Tayori home screen | "My family speaks three languages in four cities. Nobody plays twelve voice notes. Everybody plays one show." |
| 0:08–0:25 | 17 s | Phone 1, group home. The question of the day is visible. Tap Record, speak a short note in Telugu, tap Stop, tap Send. The transcript appears | "Each person records one note a day, in their own language. Saaras transcribes it with a time for every word. Sarvam 105B writes a one-line gist, and Prism scores how newsworthy it is and whether it is safe to air." |
| 0:25–0:45 | 20 s | Phone 1, play screen. As the owner, tap "Close it now and make the show", then Play. Let the audio run: the host's greeting, then the real clip of the note just recorded, then the host's next line | (Let the host and the clip be heard for about 12 seconds, then:) "That was my note, in my own voice. Sarvam 105B wrote the host's script and Bulbul speaks it. Nothing is invented." |
| 0:45–0:58 | 13 s | Same phone. Open settings, change "I listen in" from Telugu to Hindi, Save. The interface turns Hindi. Back to the play screen and Play: the host now speaks Hindi, the Telugu clip is unchanged. Tap "Read what Venki said" (shown in Hindi): the clip's words appear in Hindi | "Switch my listening language to Hindi." (Let the Hindi host be heard for about 5 seconds, then:) "Same show, same real voices. Tap a clip and Mayura translates it." |
| 0:58–1:08 | 10 s | **SLOT A: earlier shows (`feat/archive`).** Open the list of earlier shows and start one from a previous day | **SLOT A voiceover, to write when the feature lands.** About 20 words. Draft: "Every show is kept. Miss a day and yesterday's show is one tap away, still in your language." |
| 1:08–1:18 | 10 s | **SLOT B: voice note sent from Slack (`feat/slack`).** In a Slack channel, a team member sends a voice note; it shows up in the team group as today's note | **SLOT B voiceover, to write when the feature lands.** About 20 words. Draft: "Teams do not need another app. Send the voice note from Slack and it joins tomorrow's standup show." |
| 1:18–1:26 | 8 s | Split screen or quick cut: the team group's show is closed, and the written summary arrives in the Slack channel, sorted into done, doing, blocked and decisions | "For teams it replaces the standup. When the show is built, the written summary lands in Slack." |
| 1:26–1:30 | 4 s | End card: Tayori, tayori.venki.tech, "Saaras · Sarvam 105B · Prism · Bulbul · Mayura · 11 languages" | "Tayori: five Sarvam models, eleven languages, one show." |

Total: 90 seconds.

## If a slot is empty

| What landed | What to do |
| --- | --- |
| Neither | Give 10 s to the show beat (let a second clip play, so two voices are heard) and 10 s to the language beat (show a third listener, or the language picker with all eleven in their own script) |
| Only earlier shows | Drop SLOT B; give its 10 s to the Slack summary beat, and show the summary on the play screen first, then in Slack |
| Only Slack voice notes | Drop SLOT A; give its 10 s to the show beat. Put SLOT B directly before the Slack summary so the Slack story is one stretch: a note goes in, a summary comes out |

## Set up before recording

These come from how the app behaves, not from taste. Skipping one costs a
retake.

1. **Two groups.** A family group for 0:08 to 0:58, and a team group with a
   Slack incoming webhook saved in its settings for 1:18. A family group
   posts nothing to Slack.
2. **The second language must be in the group before the show is built.** A
   show is made only in its members' listening languages (at most three),
   and switching language does not re-make a show that is already built. So
   a second member, on another phone or browser, joins and sets "I listen
   in" to Hindi before the close. Without that, the switch on camera plays
   the Telugu show again with a line saying it was made in another language.
3. **The switch itself.** The listening language is changed under "You" in
   the group's settings; the player then loads the Hindi show that already
   exists. This path is read from the code (`app/api/profile/route.ts`,
   `lib/server/show.ts`) and has not been tried on a phone. Try it once
   before the real take. The fallback is to cut to the second member's phone.
4. **Give-to-get does not get in the way** as long as the phone on camera
   sent a note for the show. The second member is never shown playing it, so
   they need not send one.
5. **Retakes of the close.** A show can be built 4 times at most (one build
   and three remakes). After that, wait for the next show date or use a
   fresh group. A note sent after the close goes to the next day's show.
6. **Retakes of the Slack shot.** A show posts its summary once, however
   often it is remade. Each retake needs a show that has not posted: a new
   show date or a new team group. Have Slack open and recording before
   closing the show; the post arrives within seconds of the build finishing.
7. **Speed.** In the live runs a note took 1 to 3 seconds and a show of two
   or three notes 5 to 9 seconds to build. Cut the wait out of the video
   rather than speeding it up, and say so if asked.
8. **Credits.** Recording this live costs roughly ₹3 to ₹7 per take of the
   family beats (host speech in two languages is most of it). The demo-video
   budget is ₹100. Check the daily cap (`SARVAM_DAILY_CAP_INR`, ₹50) before
   starting: once it is reached, building stops until midnight IST.
9. **Keep these off screen:** the invite link and its code, the group
   creation code, the Slack webhook address in settings, and the browser's
   address bar on the join screen. Blur or crop if one slips in.
10. **Sound.** The show is the product, so record the phone's audio
    directly, not through a microphone pointed at its speaker. Duck the
    voiceover under the host, not the other way round.

## Not verified

- Nobody has timed this script aloud. The timings are a plan.
- The slot shots describe features I have not seen working; their screens
  and wording may differ once the branches land.
- The "family chat full of voice notes" opening shot needs a screenshot or
  a mock-up that shows no real person's messages.
