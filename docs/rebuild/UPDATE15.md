# Update 15 (asked and built 31 Dec 2026; DECISIONS 141 to 145)

1. **Chemban moves like a living one:** a skeleton with joints (`src/components/mascot/rig.ts`), a gesture for each kind of
   line, the mouth goes with the words. It stands still with "reduce motion" and rests while nobody sees it.
2. **Chemban has a natural voice** in Malayalam and English: recordings on our own site, no outside service.

3. **It says names, titles and times:** made on a computer of the office while the app runs (`voice-maker/README.md`,
   table `voice_lines`, `/api/voice-maker` for that computer alone, `/api/voice/[id]` for signed-in people).

4. **Off for everybody** until the Global Admin ticks the login (System, "Who has Chemban").

## New words for the mascot: make their recording

The unit test "has a recording of every line it says" fails when a line has none.

1. `npx tsx scripts/mascot-voice.ts` prints every line with its file name, feeling and whether it is there (`made`).
2. Make it with Svara-TTS (`kenpath/svara-tts-v1`, Apache 2.0, voice "Malayalam (Male)" / "English (Indian) (Male)", the
   feeling as its tag), trim the silence, level it, and save it as `public/voice/<file>.mp3`.
   For a better recording of the same words raise `TAKE` in `src/lib/mascot-voice.ts` and rename all files with it.
3. Listen to it: a computer cannot judge how natural it is.

A line that holds a name, a title, a place or a time needs a spoken form without it in `SPOKEN` (`src/lib/mascot-voice.ts`).
