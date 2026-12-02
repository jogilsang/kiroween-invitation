# Demo Video Shot List v2 — Kiroween Invitation (under 3 minutes)

- Baseline: 2026-11-11, branch wt/r2 (312 tests). Product direction: **decorate a squishy, moving Kiro ghost, export it as a GIF with music, and send it out.** Stickers, speech bubbles, the circular avatar, head/face tap cycling, the creak sound effect, and GIF enhancements are all in the code, so those scenes are confirmed (the "conditional" marks from the 2026-11-10 version were removed). The on-screen footage must be recorded from the final build that includes these features.
- Target length 2:50 (judges are not required to watch past 3:00, `RULES_CHECK.md` line 94). Re-record **after 11/28 and before the code freeze (12/02)**. A human records and uploads the video itself.
- v1 (`SHOTLIST.md`) is the script for the video published on 2026-11-08, so it is kept. The final submission video will be re-recorded from this v2; after uploading a new video with the same name, replace the Devpost link.
- Subtitles are in English (submission text rule). Narration is also one English voice, within one sentence per scene. A subtitle is a single line at the bottom of the screen, about 28 characters per line.

## Judging criteria abbreviations
TI = Technological Implementation (Kiro usage), DS = Design, IN = Innovation/Idea, PR = Presentation. 20% each (`RULES_CHECK.md` lines 43~50).

## Scene table

| # | Time (length) | What to show on screen | One-line subtitle draft | Criteria answered |
|---|---|---|---|---|
| S1 | 0:00–0:12 (12s) | A white Kiro ghost floats in a dark screen (blinking, breathing, tail waves). Start with a phone screen recording for the first impression of "an invitation that breathes". Problem statement: 1 a.m., coding alone, telling a friend "I'm doing Kiroween, want to join?" | "A plain text invite felt flat." | PR (what problem for whom), DS |
| S2 | 0:12–0:38 (26s) | Press the ghost with a finger → it flattens and then wobbles back (squish). Drag to stretch up and down, then press. **Each tap on the head changes the costume (creak if sound is on), and each tap on the face changes the expression** (8 kinds, including wink, sleepy, surprised, blush, joy). Show the Next costume / Next expression buttons for keyboard and screen readers in one cut. One line that `pose(t)` drives the preview with the same function. | "Press it. Tap its head. It answers." | DS (squishy feel), IN |
| S3 | 0:38–1:05 (27s) | Choose Pirate Crypt from the look gallery, enter a Korean nickname, and enter date, time, and place. Background (graveyard), Remix 3 times. **Add a sticker and drag it into place with a finger in the preview, and add the speech bubble "Boo!"** (the slider remains as the keyboard path). | "Pick a look. Drag stickers on." | DS, IN |
| S4 | 1:05–1:20 (15s) | Sound plays only at the moment the music toggle is **tapped** (muted indicator at first). Select a track (spooky waltz, with a tick when switching). All sound effects are synthesized in code: squish (on press), creak (when the costume changes), pop (GIF saved successfully), chime (link copied, calendar saved). Subtitle: music is CC0, sound effects are synthesized in code. | "Music starts only when you tap." | IN, TI (license hook, synthesized sound), DS |
| S5 | 1:20–1:50 (30s) | **Save as GIF**: progress indicator → completed size (about 1.3 MB) shown → the file **loops seamlessly** in a chat-app mockup or Finder preview (pop on completion). The code has logic that, when the size budget is exceeded or it fails, reduces step by step and retries up to 3 times and tells the user why (one subtitle line is enough in the video). Next, **choose the circular avatar export and show it as a round profile picture (PNG with transparent corners)**, and save the story 9:16 PNG. | "One tap. A GIF that loops." | PR (works end to end), IN, DS |
| S6 | 1:50–2:08 (18s) | Copy link (chime) → new tab (open in a messenger if on a phone). Recipient's screen: the same invitation and stickers, countdown, Add to calendar, Make your own. When the recipient turns sound on, the door-opening open sound effect plays. No server or account. | "Same link, same ghost. No server." | PR, DS |
| S7 | 2:08–2:20 (12s) | Terminal `node --test` → **312 tests** (replace with the actual value right before recording) green. One line on the 17 property-based tests. "Same settings, same bytes": the GIF too has the same bytes for the same settings (`test_gif_is_deterministic`). | "Same settings, same bytes. Even the GIF." | TI, IN |
| S8 | 2:20–2:42 (22s) | `.kiro/` tree: spec with 81 requirements (EARS), steering (motion, audio-license, media-pipeline), hooks (log of audio-license-guard blocking audio not on the list), 6 agents (media-lab may write only GIF and audio files), cmux + git worktree 3-tab parallel work. Then the two bugs Kiro Crew found in the browser (`CREW_FINDINGS_R2.md`). | "Spec first. Hooks as night watchman." | TI |
| S9 | 2:42–2:50 (8s) | The finished invitation full screen, the ghost winks once. No logo card; only the URL as a subtitle. | "Model says, code decides." | PR, IN |

Total 170 seconds (2:50): 12+26+27+15+30+18+12+22+8. With 10 seconds left until 3:00, even if cuts grow, absorb them by editing S3 and S5 so it does not exceed 2:55.

## Which scene answers each judging criterion

| Criterion | Scenes that answer it | One-sentence basis |
|---|---|---|
| TI (Kiro usage) | S7, S8, S4 | Spec (R1~R87) + test-name traceability, hook firing log, steering, agent write permissions, parallel worktrees, Crew independent review. S4 connects the audio license hook to an actual scene |
| Design | S2, S3, S5, S1 | Squishy touch, costume/expression changed by head/face taps, drag-and-drop stickers, a dark glowing look, a GIF that loops seamlessly, motion from the very first scene |
| Innovation | S2, S4, S5, S7 | One pure function `pose(t)` drives the preview, GIF, and avatar, determinism without a model, sound effects synthesized in code |
| Presentation | S1, S5, S6, S9 | Starts with one person's scene, works from start to finish (create → GIF → link → recipient), under 3 minutes |

## Music and material rules (`RULES_CHECK.md` line 97: no copyrighted music or trademarks without permission)
- For background audio in the video, use only the **3 CC0 tracks the app plays** (`assets/audio/LICENSES.md`: spooky-waltz, cute-tune, creepy-ambient) and code-synthesized sound effects. Do not use external BGM, paid libraries, or the YouTube audio library. Narration is a human voice or TTS.
- Even with CC0, a YouTube Content ID claim can occur (limits section of `LICENSES.md`). Right after upload, a human checks "Copyright"; if a claim appears, turn off the music for that segment and re-upload with sound effects only.
- The ghost shown with the Kiro logo on screen is product material. Other third-party logos (AWS, Google, messenger app icons) are blurred or replaced with generic icons. The chat-app mockup does not use app names.
- Record in a clean Chrome guest window so that account IDs, keys, customer names, and the user's other tabs are not visible on screen.

## Pre-recording checks (human-only)
- [ ] Confirm the live URL is the final build containing PW7~PW10 (tab cycling, link v2, avatar, sticker drag) (a build from after the 12/02 code freeze). No stale tabs.
- [ ] Mix in one **real-device phone screen recording** for S5 and S1 (a scene of operation on the target device, `RULES_CHECK.md` line 95).
- [ ] Listen to the S4 sound yourself and decide the volume and track (the agent cannot hear sound, unverified item in `KIRO_EVIDENCE.md`).
- [ ] Re-read the S7 test count with `node --test` right before recording (value on 2026-11-11 is 312, 17 property tests).
- [ ] For S2 and S3, try the head/face taps and sticker dragging with **real-device touch** yourself, and shorten the cut if the feel is awkward (a human has not yet confirmed the phone touch feel, `tasks.md` PW10).
- [ ] Listen to the sound effects of S4 and S6 (squish, creak, pop, chime, tick, open) yourself, and lower the volume in the video for any that grate.
- [ ] Use in narration and subtitles only features that were actually captured in the recording. Phone Safari and Firefox were not checked, so do not say "it works on all devices".
- [ ] Watch the finished cut once from start to finish, confirm the length is under 3:00, set YouTube to public.
