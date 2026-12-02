# Kiro Crew Second Review Brief (2026-11-05)

> Look again only at what changed since the first review (`CREW_FINDINGS.md`). Do not fix code; investigate and propose only.
> Deliverable: a single file in this folder, `CREW_FINDINGS_R2.md`. Attach to each claim "which file/behavior it was verified against". Write anything you could not verify as "unverified".

## 1. What changed since round one (cross-check against files)
- 4 costumes (dracula, mummy, pirate, skeleton) and 3 backgrounds: `engine/costumes.js`, `engine/scenes.js`
- 3 export sizes (square, story 9:16, wide 16:9): `renderSvg(cfg, {format})` and `formatSize` in `engine/svg.js`
- Calendar file (.ics): `engine/ics.js`, app button `saveIcs`
- 6 presets: `engine/presets.js`, app gallery `buildPresets`
- Remix: `engine/remix.js`
- Contrast (WCAG 4.5:1) fix: fixed 2 button gradients. Test `tests/contrast.test.js`
- Second red-team round (B1-B20): `docs/redteam_probe.mjs`, bottom of `docs/RED_TEAM.md`. 2 bugs (R43, R44) were fixed after writing the tests first.
- Requirements R22-R44, the WBS section of `tasks.md`
- 117 tests pass (`node --test`).

## 2. Re-check whether first-round findings were addressed
hat/horns not rendered, nickname length 40 vs 24, keyboard movement, tasks cleanup. Verify directly that they are fixed.

## 3. What we want to see anew (answer in this order)
1. Are there combinations where the new features collide? For example: costume + hat, costume + many assets, text clipped at story/wide sizes, long Korean event text.
2. Are there inputs the second red-team round missed? In particular `.ics` (RFC 5545 line breaks and escaping), share link round trips, and normalization of the new fields (costume, scene, tints, event).
3. Is the contrast test actually meaningful? Is approximating the text background with `bg0`/`bg1` a safe approximation (text over fog and vignetting)? Point out any weak assumptions.
4. Do the 6 presets look different enough from each other, and do the names convey meaning (`engine/presets.js`)?
5. From the "public judge's first minute" viewpoint: is it clear on the first screen what to do? The top 3 things to fix first.
6. Claim check: are there sentences in `docs/KIRO_WRITEUP.md` and `docs/KIRO_AND_CREW_STORY.md` that are not backed by code or tests?
7. Verdict: GO / GO with fixes / NO-GO (against the 12/02 code freeze). List the items to fix in order of severity.

## 4. Constraints
- For proposals that add a server, login, or DB, state explicitly that they are "options that break the serverless philosophy".
- No proposals that put AI/randomness/clock in the render path (determinism).
- If you cannot check browser compatibility (Safari/Firefox/mobile) yourself, leave it as "unverified".
