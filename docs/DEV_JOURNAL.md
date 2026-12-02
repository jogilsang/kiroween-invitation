# Development journal and retrospective

How we built Kiroween Invitation with Kiro and Kiro Crew in two days of production week, and what a spec-first workflow did and did not buy us. This complements `KIRO_WRITEUP.md` (which tools we used) and `KIRO_EVIDENCE.md` (dated log). Every claim below points at a commit, a file or a test count in this repository.

## Limits up front

We have no control group. We never built this app without a spec, so we cannot say it was faster or better than another method, and we give no such number. Everything below is what we observed in this one project, with one team and one conductor.

## What the spec looked like

| Item | Value (on wt/r2 after round 4) |
|---|---|
| `requirements.md` | 86 EARS requirements, 238 lines |
| `design.md` / `tasks.md` | 141 / 84 lines |
| Tests that requirements name | 183 |
| Whole suite (`node --test`) | 312 tests, 0 failures |
| Property tests (fast-check) | 17 properties, about 4,400 generated cases |

`.kiro/hooks/spec_trace_check.sh` fails (exit 2) when a requirement names a backticked `test_*` that does not exist in `tests/`, or a task cites an unknown R number. Today it reports clean: 86 requirements, 183 named tests. Its limit: it checks that a name exists, not that the test proves the requirement.

## Timeline

| Date | What happened |
|---|---|
| Nov 5 | Spec and steering first (393a4d7). Then the pivot from ASCII to SVG: spec rewritten (5d1b4e6) before the renderer. |
| Nov 9 | Receiver-view requirements R60-R69 (65045c6), then spec-trace check (6d62b26). |
| Nov 10 AM | Production-week requirements R70-R85 committed with the audio assets (335379c), then code: pose and spring (8ebf85e), audio (aedf507), GIF encoder (97fabff). |
| Nov 10 PM | Round 1: five feature branches merged into one integration branch (4fd968f, 806e753, 9170e7b, 9a8c8d4). |
| Nov 10 PM, Nov 11 AM | Round 2: R75 tap-to-cycle (d3ddb0b), creak sound (be82cc8), sticker dragging (22db51a); Nov 11: doc alignment (90594c2 to 5865867). |

The pattern held per feature: spec commit, failing test, code, look at a real render. For example, the avatar requirements (a55cef3) landed before the avatar code (dab9ab3).

## How Kiro Crew was used

Seven git worktrees, each on its own branch: audio, gif, motion, stickers, docs, integrate, r2. Round 1 ran five in parallel; round 2 ran in sequence on top of the integration branch.

- Each task had a start brief and an end report. We re-ran the tests ourselves instead of trusting the report. The suite count moved 213, 222, 227, 241, 273, 283, 285, 292, 293, then 312 after round 4.
- Before merging, we dry-ran the merge to find conflicts. The three real ones were in `app/main.js`, the deploy staging list and `engine/svg.js` (avatar and sticker layers had to coexist). We resolved them on the integration branch, not on main.
- Approval points stayed with the human: merge to main, push to the public repo, and the Devpost form. The agents committed locally only.
- Checks no agent can do are marked human-only: real phone testing and listening to the music and effects.

## Round 4: design review, build, fresh-eyes re-review

Round 4 ran as three separate passes on wt/r2: a design review of the screens (18ee466), the implementation as five small commits (52a1576 to bffa4a9, written as requirements R88 to R92 first), and a re-review by a worker that had not seen the first report and judged the result from its own screenshots (37a546f). The re-review rated four of the five findings as resolved and one, the phone layout, as partly resolved, and it found no regression; the suite went from 293 to 311 tests, 18 of them written against R88 to R92. It also raised three new issues (keyboard focus hidden under the sticky preview, a layout jump when a prop chip is switched on, and the calendar reason sitting away from its button), which we fixed afterwards, plus a result message that never cleared (it now clears after about 7 seconds or by a close button, and failures stay), one more test (312 in total). The re-reviewer deliberately did not look at the earlier "before" screenshots; we did not measure whether using a different worker beat a single reviewer, so we claim no benefit from it.

## What the spec caught

1. Placeholders that were not enforced. In round 2, R73 and R76 still said "tests planned". R73 named `test_reduced_motion_shows_rest_pose`, which did not exist; the real tests had other names. The trace check missed it because the name was not in backticks. Fixed in 5865867, which also added the missing R76 fallback test.
2. Spec lagging behind code. The sound effects open, chime and tick were already implemented, but R84 listed three effects. R84 now lists six, with one trigger each (90594c2).
3. A red check that meant something. On the main branch the trace check failed because R86/R87 named avatar tests that did not exist until the avatar branch merged. It went green after the merge.
4. Numbers drifting. `audit_submission.sh` (17 checks) plus a manual pass brought the docs from 273 to the current test and property counts (3fbc266).

## What testing in a real browser caught

While working on R75 (tap the head to change costume), the press-squash from R74 did nothing in an actual browser. Full-canvas background rects sat on top of the ghost and swallowed pointer events. Unit tests passed, because they never touch hit-testing. The fix is two lines of CSS (0ac420f). Without the spec asking "pressing the ghost SHALL squash it" and a real-browser check, R74 would have stayed "done" on paper.

## Determinism as the verification method

The engine uses no `Math.random` and no clock, so the same settings give byte-identical output. We compare bytes rather than judge by eye: `test_gif_export_is_byte_identical_for_same_settings`, `test_gif_is_deterministic`, and the SVG determinism property. This made the integration safe: after merging five branches the existing byte tests were there to flag layer-order mistakes (we did not record a case where they fired). It also survived the ASCII to SVG pivot.

## What was hard

- Maintenance cost. Each feature meant editing requirements, design, tasks and tests. Docs drifted from code at least three times (items 1, 2 and 4 above) and needed dedicated cleanup commits.
- The trace check is shallow, as noted. A wrong test with the right name passes.
- Worker limits. The last round-2 worker (the spec and docs alignment task) stopped on the evening of Nov 10 when the monthly usage limit hit, before it had committed anything. We resumed it the next morning and it finished in four commits. The spec and task list made resuming simple, but the task sat idle overnight.
- Not verified: iPhone Safari GIF export and sound, and listening to the generated effects and music. These are scheduled for a person; we make no claim about them.
- Hooks: some hooks did not fire on the default Kiro CLI engine (see `KIRO_WRITEUP.md`); we ran the scripts by hand.

## What we would say to a teammate

The spec paid off most when the project changed (the SVG pivot kept 18 of 21 requirements) and when several workers touched the same files: the requirement IDs gave each branch a shared vocabulary and the named tests told us when a merge broke something. It cost real writing time, and it did not replace looking at the product in a browser.
