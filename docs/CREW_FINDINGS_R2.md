# Kiro Crew Second Review Results (R2)

> Result of carrying out `docs/CREW_RESEARCH_BRIEF_R2.md`. No code or documents were modified; only this file was created.
> **[verified]** = read from a file, ran a command, or seen in a real Chrome. **[inferred]** = deduced from code and calculation. **[unverified]** = not seen.
> Browser checks were done only with one Chrome on a local server (`http://127.0.0.1:8139/app/index.html`). Safari, Firefox, and mobile were not checked.
> No account IDs, keys, or tokens are recorded.

---

## 1. Verdict: GO with fixes (against the 12/02 code freeze)

The engine is still solid. All 117 `node --test` tests passed [verified], and forged share-link input safely falls back to defaults [verified].
However, there are **2 browser bugs that the tests, which were only run in Node, missed** (S1, S2). Both were reproduced in a real Chrome.
The live site is still the first-round build, so what judges see right now is a screen without the second-round features (S3).
Fix S1–S4 and redeploy, and it is GO.

### Items to fix (by severity)

| # | Severity | Item | Verification |
|---|---|---|---|
| S1 | **Blocker** | The `.ics` feature does not work at all in the browser (`Buffer is not defined`) | [verified] real Chrome console |
| S2 | **High** | 8 inline SVGs share the same `id`, so the palette does not apply properly to the preview, and the preview and PNG results differ | [verified] real Chrome screenshot |
| S3 | **High** | The live site and `dist/` are the pre-second-round build | [verified] curl, diff |
| S4 | Medium | The README run command causes a 404 and a blank screen | [verified] curl |
| S5 | Medium | The nickname/place PII scan lets full-width-digit phone numbers through | [verified] executed |
| S6 | Medium | `.ics` input is weak on Korean dates/times, and it is not visible why the button is disabled | [verified] executed |
| S7 | Medium | Long Korean text may overflow the canvas | [inferred] calculation, render not seen |
| S8 | Low | Numbers and claims in the docs are stale (`KIRO_WRITEUP.md`, etc.) | [verified] |

---

## 2. Whether first-round findings were addressed

| First-round finding | Status | Evidence |
|---|---|---|
| hat/horns are not drawn | **Fixed** [verified code, rendered screen not seen] | `hat()`, `horns()` added to `engine/svg.js`, `data-part` attribute, `tests/crew_findings.test.js` |
| Nickname length 40 vs 24 | **Fixed** [verified] | `app/index.html` `maxlength="24"` + notice text, label checked in a real Chrome |
| Keyboard movement for purpose | **Fixed** [verified code] | Roving tabindex + arrow keydown in `app/main.js`. Actual key presses not tried |
| tasks checkboxes | **Mostly fixed** [verified] | 42 checked, 2 unchecked (P16, Q7). Q7 is stale: slots, Remix, scenes, sizes, .ics, costumes, and presets remain as "later" though all are implemented. P16 needs its wording updated because contrast measurement is partly addressed by `contrast.test.js` |
| Non-Latin nicknames disappear (G1) | **Fixed** [verified] | `NICK_DISALLOWED = /[^\p{L}\p{N}\p{M} \-_.!?]/gu`. However, this change created S5 |
| First-round unverified items (Safari/Firefox/mobile, PNG save) | **Still unverified** | Not seen this time either |

---

## 3. Answers by question

### 3-1. Combinations where new features collide

| Combination | Status | Evidence |
|---|---|---|
| Palette selection + preview | **Broken (S2)** | See S2 below |
| Preview vs PNG save | **Come out different [verified structure, inferred result]** | The preview is affected by duplicate ids, while `savePng` reads only the single `renderSvg(cfg)` as an image, so it is unaffected. What the user sees and what is saved can differ |
| Pirate costume + hat | **May overlap [inferred]** | In the screenshot the pirate bandana sits at the top of the head (y about 275-310), and the `hat()` brim is near `headTopY + 22`. The rendered combination was not seen |
| Moon + haunted-house scene | **Slight overlap [verified coordinates, screen not seen]** | Moon center (850, 250) with radius 96 → bottom at 346. House roof peak at y=306 (`scenes.js`). The `Classic Haunt` preset is exactly this combination |
| Many costumes/decorations | No problem [verified coordinates] | Prop slots are fixed, so they are designed not to overlap each other (`propsSVG` in `svg.js`) |
| Text clipped at story/wide sizes | **Not clipped if the original is not clipped [verified code]** | The square artwork is placed in the center as-is and only the background is filled (second branch of `renderSvg`). Per-size rendered screens are **[unverified]** |
| Long Korean text | **Overflows (S7)** | See S7 below |

**S2 (High) Duplicate ids — reproduced in a real Chrome**
- Cause [verified]: `buildPresets()` inserts the 6 preset thumbnails via `innerHTML`, and the main preview is also inserted into the same document as an inline SVG. Each SVG defines `id="bg"`, `ghostFill`, `ghostGlow`, `fog`, and so on, and the same ids existed **7 times each** in the document (13 ids duplicated per `document.querySelectorAll('[id]')`).
- Result [verified]: I changed the palette to `indigo`, but the stop of `document.getElementById('bg')` was the first thumbnail's magenta (`#4a0b40`...), while the main SVG's own `#bg` was indigo (`#151563`...). Since `url(#bg)` resolves to the id that appears **first** in the document, the preview's background, fog, ghost glow, and pumpkin gradient all looked magenta. In the screenshot the palette was indigo but the background and glow were magenta-purple, and only the text color (`fill="#6c7bff"`, set directly) came out indigo.
- Impact: The 3 palettes are barely distinguishable in the preview. The preset thumbnails all use the first thumbnail's palette, so they look even more alike to each other. In the first minute, a user may feel that "changing the palette changes nothing".
- Relation to determinism: The engine output itself is correct (a standalone SVG is exact). The problem is how the app puts multiple SVGs in one document.
- Suggestion (code not modified): (a) make ids unique with a prefix passed by the caller, like `renderSvg(cfg, {idPrefix})` (no randomness or clock needed, determinism kept), or (b) insert thumbnails as `<img src="data:image/svg+xml,...">` to separate them from the document. (b) is the smallest, with no engine change. However, if the main preview is also switched to `<img>`, the accessibility text handling needs to be revisited.

**S1 (Blocker) `.ics` does not work in the browser**
- Cause [verified]: `engine/ics.js:93` uses `Buffer.byteLength(ch, "utf8")`. `Buffer` is Node-only and does not exist in the browser. The tests ran in Node, so they passed. `tests/ics.test.js` in this file also uses `Buffer`.
- Reproduction [verified]: Opening it in a real Chrome from the local server shows `Uncaught ReferenceError: Buffer is not defined` in the console (when the share link contains the date `Oct 31` and time `7pm`, once at startup and 4 more times afterward). Also, after `delete globalThis.Buffer` in Node, calling `buildIcs` throws the same error.
- Result: At the end of `render()`, `syncIcsButton()` calls `buildIcs()` and throws → the update of the button's `disabled` never runs → **the "Add to calendar" button stays disabled** (`disabled` is baked into the HTML by default). If the share link has a date, the exception also occurs at startup. If the date is empty, `buildIcs` returns null early, so no error shows. So it stays hidden until a date is used.
- Suggestion: Change to `new TextEncoder().encode(ch).length` using `TextEncoder`. It works in both Node and the browser.
- Preventing the same kind of recurrence: There is a test that the engine keeps "no DOM/network/randomness/clock", but **there is no test forbidding Node-only globals (`Buffer`, `process`)**. It is worth adding a test that imports the engine in an environment without `Buffer` and calls `buildIcs` once (the same pattern as the first-round finding that "tests check the rule, not the behavior").

### 3-2. Inputs the second red-team round missed

Red-team B1-B20 is broad and careful (prototype pollution, header injection, huge input, costume/scene fallback). Still, what it missed:

| Input | Result | Evidence |
|---|---|---|
| **Full-width-digit phone number** `０１０-１２３４-５６７８` | **Passes the PII scan** and goes into the SVG as-is | `\d` in `engine/scan.js` matches only ASCII digits. A gap created when R25 allowed `\p{N}`. Confirmed by execution: ASCII is blocked, while full-width and Arabic-Indic digits (`٠١٠ ...`) pass |
| Repeated combining marks (`Z` + `U+0300`×23) | Cut to a length of 24 code points and passes | There is a length limit, so not a big problem. Only visual clutter [inferred] |
| URL in the place field (`https://evil.example/a?b=c&d=e`) | Remains as `https://evil.example/a?bcde` (`=` and `&` removed) | `TEXT_DISALLOWED` allows `:` and `/`. If it goes into the `.ics` `LOCATION`, a calendar app may show it as a link [inferred]. A path for the person who creates the share link to plant a link on the recipient |
| `.ics` date year differs from `year` | Entering `2027-10-31` gives `DTSTART` in 2027 but `SUMMARY` of `KIROWEEN 2026` | Confirmed by execution. May confuse users |
| Ambiguous `11/10` | Guessed as November 10 | The code states that only month/day order is supported, but this conflicts with "never guess" in the `ics.js` header |

Share link round trips and normalization of the new fields were fine [verified by execution]:
- The link parameter for the maximum combination (11 assets, all colors, costume, scene, 3 event slots) was 716 characters and was exactly identical after a round trip.
- Forged inputs (`t` as an array, string, or `__proto__`; `e` as a string or an object array; `k` as `__proto__`; `s` as an object; `pa` as a string) all became safe defaults with `ok: true` (no pollution). However, because it is `ok: true`, the app does not show a "link is broken" notice (minor).

`.ics` format (RFC 5545) check:
- Line folding (75 octets), newline stripping, escaping of `\`, `;`, `,`, CRLF, `VALUE=DATE` for all-day events, and end times that cross midnight are all correct [verified by execution: `11:30 PM` → next day `013000`].
- **`DTSTAMP` is a floating time, not UTC (`Z`)** [verified code]. RFC 5545 requires UTC. The code put in the event start time "to avoid using the clock". Whether Google, Apple, and Outlook accept this is **[unverified]**.
- The UID is a hash of the settings, so the same settings give the same UID. If the same gathering is edited and downloaded again, the calendar can merge it into the same event (both an advantage and a caution).

### 3-3. Is the contrast test meaningful

`tests/contrast.test.js` is meaningful because the calculation helper is correct (21:1, 1:1) and it reads the UI button colors straight from the CSS. However, **the background assumption for SVG text is weak**:

- It approximates the text background only as `bg0` (`bg1` for the banner) [verified]. But the title, subtitle, and footer (y=930~1046) sit on top of the fog layer (from `y=486`, purple `mist` color, alpha up to 0.5 at `strong`). The background gets that much brighter, lowering contrast.
- Calculation [inferred, assuming average fog alpha 0.25]: the subtitle (glow color) is 4.22 for deeppurple, 4.42 for magenta, 4.55 for indigo. At alpha 0.5 it is 2.89~3.15. The subtitle is 25px, which falls under WCAG's large-text criterion (regular text of 24px or more, 3:1), so most pass. But that is an assumption not written in the test.
- The footer (16px, opacity 0.55) exceeds 4.5 at 4.68~4.96 with fog 0.25 [inferred calculation].
- The vignette (darkening the edges) raises contrast, so it is the safe direction. Cases where text sits behind a pumpkin glow, props, or a scene are almost nonexistent given the slot design [verified coordinates].
- Conclusion: The approximation is not "safe", but the real risk is low. To make it safe, (a) lay a semi-transparent dark band behind the subtitle and footer, or (b) change the test background to `bg0` mixed with fog and separately check 3:1 for text of 25px or more. Actual pixel sampling is **[unverified]**.

### 3-4. The 6 presets

| Preset | Palette/light/mood | Costume/scene | Assets |
|---|---|---|---|
| Classic Haunt | magenta / strong / screaming | none / house | moon, bats, cobweb, pumpkins, candle |
| Vampire Ball | deeppurple / soft / uneasy | dracula / sky | moon, bats, candle, cobweb |
| Pirate Crypt | indigo / strong / screaming | pirate / graveyard | skull, crow, tombstone, moon |
| Mummy's Tomb | deeppurple / soft / hollow | mummy / graveyard | tombstone, candle, cobweb, skull |
| Bone Orchard | indigo / strong / hollow | skeleton / forest | skull, crow, bats, moon, tombstone |
| Witching Hour | magenta / strong / uneasy | none / forest | hat, cat, moon, bats, pumpkins |

- The names convey their meaning well (they match the costume and scene) [verified].
- **How different they look from each other**: the 4 presets with costumes are clearly different even in thumbnails [verified screenshot]. By contrast, `Pirate Crypt` and `Bone Orchard` share palette and light, and 4 of 5 assets (skull, crow, moon, tombstone) overlap, so they are similar apart from costume and scene. `Vampire Ball` and `Classic Haunt` also share 3 assets. `Witching Hour` is expressed with a hat rather than a witch costume, so it comes closest to "no costume".
- The biggest problem is S2. All 6 thumbnails use the first thumbnail's palette, so **palette differences vanish from the screen**. Fixing this should make the 2 indigo (blue-family) presets noticeably different.
- Suggestion: Look again after fixing S2, and if they are still similar, swap one asset of `Bone Orchard` (for example, cat or candle instead of crow).

### 3-5. "A public judge's first minute"

- First screen [verified screenshot, 1512px wide]: a long control panel on the left, a large invitation on the right. The 6 presets are at the very top, so "try one click" is clear. This is good.
- However, the **save/share buttons are at the very bottom of the panel** (you must pass through Purpose, Year, Nickname, Mood, ... Assets, and Export size to reach them). The first screen in the screenshot shows only up to Mood. A judge looking for "how do I take the result away" must scroll a lot [verified].
- The app is named "ASCII Invite" but the output is vector SVG. The README explains this, but the first screen does not. A judge may expect ASCII art and be surprised [inferred].
- Top 3 to fix first:
  1. **S2 palette/preset id collision** (the palette seems not to change = the most noticeable bug).
  2. **Make the save/share buttons visible on the first screen** (move them to the top of the panel or pin them below the preview). A pure CSS/HTML change.
  3. **One line of guidance on the first screen** ("Pick a look, add your name, save or share") + a one-line explanation of the name.
- The mobile first screen is **[unverified]**. The CSS uses a single-column layout at 760px and below (`@media (max-width: 760px)`), so on mobile the preview is pushed below the controls, which may be even less favorable [inferred].

### 3-6. Checking claims in the docs

`docs/KIRO_WRITEUP.md`:
| Sentence | Verdict | Evidence |
|---|---|---|
| "21 EARS requirements, 30 passing tests (24 unit + 6 PBT), ~550 lines of pure engine" | **Stale** | Requirements are R1~R44 (44), tests are 117, the engine is 1,330 lines [verified] |
| "The site was not yet deployed at write time" | **Stale/contradictory** | The live site responds with 200 [verified]. However, the live site is the pre-second-round build (S3) |
| "`art-tuner` (owns the SVG→grid assets)", `ascii-engine` | **Stale** | The agent file names are still `ascii-engine.json` and `art-tuner.json`. The grid assets were deleted in the pivot (`KIRO_EVIDENCE.md`) |
| "verified in real Chrome ... only console error was a missing favicon" | **No basis for the current version** | This time 2 kinds of `Buffer` exceptions appeared in a real Chrome (S1). That sentence is from before `.ics` was added |
| "the red-team agent ... same pattern that caught regressions in a prior hackathon" | **Unverified** | Cannot be confirmed from this repository |
| "the hooks run" | **Unverified** | There is a record in `KIRO_EVIDENCE.md`, but I did not run them this time |
| "1,950 generated cases" | **Correct** [verified] | Sum of numRuns in `pbt.test.js`: 250+250+500+400+250+300 = 1,950 |

`docs/KIRO_AND_CREW_STORY.md`:
| Sentence | Verdict | Evidence |
|---|---|---|
| "30 tests became 37 ... `tests/crew_findings.test.js`" | Correct [verified] | That file has 7 tests (30 + 7). It would be good to update to the current 117 |
| "a real headless-Chrome run (join, notice, recruit, wrap-around, back)" | **Unverified** | I did not press keys this time (the code exists) |
| "Still open: ... WCAG contrast measurement" | **Stale** | `tests/contrast.test.js` was added (though with the limits in 3-3) |
| "Crew asked permission on every read ... 0.11.2" | **Unverified** | In this environment some read tools were refused and I read via retry. I could not see version information |
| "The gap it found is now closed by a test" in the video beat | Partly correct | True for hat/horns and so on. S1 and S2, newly found in the second round, are still open |

In addition, for the STORY's structure of "Crew independently reviews what Kiro built", the fact that it found S1 and S2 this time is in fact the best evidence (the same pattern as the first round: tests pass, but it is broken in a real browser). It is worth adding to the docs after the fix.

---

## 4. Remaining items

**S3 (High) The live site and dist are the pre-second-round build** [verified]
- When I fetched the live `index.html` with `curl`, `saveIcs` appeared 0 times (it is present in files from after the second round).
- `https://.../engine/ics.js`, `presets.js`, and `costumes.js` all respond with `200 text/html`. The files do not exist, so this is CloudFront's 404 → `index.html` substitute response (CustomErrorResponses in `template.yaml`). That is, **a request for a missing module returns HTML without an error, but the `import` fails with a MIME error**.
- `diff -rq engine dist/engine`: `costumes.js`, `ics.js`, `presets.js`, and `scenes.js` are absent from `dist`, and `index.js`, `invite.js`, `remix.js`, `share.js`, and `svg.js` differ.
- Suggestion (a human runs it): `node deploy/stage.mjs` → deploy → confirm on the live site that `engine/ics.js` arrives as `application/javascript`. Deployment is outside my permissions, so I did not do it. Deploy after fixing S1 and S2.

**S4 (Medium) README run command gives 404** [verified]
- `README.md` and the `serve` script in `package.json`: `python3 -m http.server 8137 --directory app`. But `app/main.js` imports `../engine/index.js`. When served with `--directory app`, `/engine/index.js` is a 404 (confirmed by execution). If a judge follows the README, they get a blank screen with the controls `hidden`.
- Suggestion: Instruct to start the server from the repo root and open `/app/`, or point to the live URL first. (This check was also done with a root server.)

**S6 (Medium) `.ics` input coverage** [verified by execution]
- Supported: `Oct 31`, `10/31`, `2026-10-31`, `10월 31일` (October 31), times `7pm`, `19:00`.
- Not supported (→ null, button disabled): `2026년 10월 31일` (October 31, 2026), `10월 31일` (October 31) + `19시` (19:00), `오후 7시` (7 PM), `31/10`.
- `오후 7시` (7 PM), which Korean users are most likely to type, does not work, while the UI's example text introduces a Korean date (`10월 31일`, October 31) and gives only English (`7:00 PM`) as the time example.
- The reason the button is off appears only in the `title` tooltip. Mobile has no hover, so it is not seen. Suggestion: show the hint as `aria-live` text.

**S7 (Medium) Long text overflow** [inferred, render not seen]
- Assumption: one Hangul character ≈ the font size, English ≈ 0.5×. When the event line (24px) is at maximum length (date 16 + time 12 + place 32, all Korean), it is about 1,578px, exceeding the frame's inner width of 1,008px. A realistic example (`10월 31일 · 오후 7시 · 서울 강남구 역삼동 카페`, "October 31 · 7 PM · a cafe in Yeoksam-dong, Gangnam-gu, Seoul") is about 583px, which is fine.
- A 24-character Korean nickname + recruit subtitle also reaches the frame at about 1,000px. There is no logic to shrink or wrap the text (no `textLength`/`tspan`) [verified code].
- B20 checked only that "the SVG is well-formed with long Korean text" and did not check "whether it fits on screen".
- Suggestion: Fix the maximum width of the event line with `textLength` + `lengthAdjust="spacingAndGlyphs"`, or add a pure function that shrinks the font size in steps by length (no randomness or clock, determinism kept).

**Browser compatibility [unverified]**
- Safari, Firefox, mobile rendering, and PNG save were all not seen (Chrome only).
- Modern features visible in the code: `structuredClone` (presets), `Object.hasOwn` (svg), Unicode property regex `\p{L}` + `u` flag, `crypto.getRandomValues` (Remix). All work in modern browsers, but Safari below 15.4 may be blocked [inferred].
- `savePng` reads the SVG as an `Image` and draws it to a `canvas`; the behavior difference when Safari does `drawImage` on an image containing SVG filters is **[unverified]**.

---

## 5. What was not done / limits
- I did not actually save a PNG, and did not import the `.ics` into Google or Apple Calendar.
- I did not see the screens for the story/wide sizes.
- For keyboard movement, I only read the code and did not press actual keys.
- The Chrome window used for checking had the user's other tabs open. I did not touch those tabs and did not record their contents. The app tab (the local server address) is left open.
- All suggested fixes must be applied by a human. Not one line of code was changed in this review.

## 6. Serverless/determinism check
- None of these suggestions requires a server, login, or DB.
- `idPrefix` in S2 works by the caller passing a string, so no randomness or clock enters the engine. The same input gives the same output.
- The Remix seed is made only in the app with `crypto.getRandomValues`, and the engine stays pure (`main.js`, `remix.js`) [verified].


---

## 7. Resolution (added by the builder, 2026-11-05)

| # | Finding | Status |
|---|---|---|
| S1 | `Buffer` in `ics.js` | **Fixed** (R45), test deletes `globalThis.Buffer` |
| S2 | duplicate SVG ids | **Fixed** (R46): thumbnails are `<img>`; 0 duplicate ids in headless Chrome; palettes now differ per thumbnail |
| S3 | live site is the old build | **Open until redeploy** (block G) |
| S4 | README serve command 404 | **Fixed**: serve the repo root, open `/app/` |
| S5 | full-width digits pass PII scan; links in place | **Fixed** (R47) |
| S6 | Korean date/time, why the button is off | **Fixed** (R48, R50) |
| S7 | long Korean text leaves the frame | **Fixed** (R49), estimated width, not measured with a real font |
| S8 | stale numbers in docs | **Open** (block G) |
| DTSTAMP not UTC | **Fixed** (R48) |
| `.ics` year differs from `year` field | Open, documented (the date text wins) |
| `11/10` read as month first | Documented: month-first is the only numeric order; stated in the UI hint |
| Safari/Firefox/mobile, PNG save, calendar import | **Still unverified** |
