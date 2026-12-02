# YouTube description note (text only; nothing is uploaded from here)

Paste this line into the video description. The figure is the count printed by `node --test`; re-run it after the branches are merged and correct the number if it changed (it was 131 on 2026-11-08 and 139 after 8 static checks, 158 on 2026-11-09 in the kiro-docs2 worktree, 213 on 2026-11-10 at main aa9f9eb, 292 on 2026-11-11 on wt/r2). Re-run after the last merge before freeze.

> Final check: 312 tests pass (`node --test`), including 17 property-based tests (about 4,400 generated cases). Code: https://github.com/jogilsang/kiroween-invitation

Notes
- The video itself runs under 3 minutes by design (see `SHOTLIST.md`); the exact length is not recorded here, so no length is claimed in this line.
- If the video already says "127 tests" or "117 tests" on screen, this line is the correction: 117 was the count when Crew found two bugs on 2026-11-05, and 127/131 were earlier counts of the same suite.
