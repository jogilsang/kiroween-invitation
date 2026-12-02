# Kiro Crew Research Brief — ASCII Invite production readiness & feature discovery

> This document is the **briefing handed to the Kiro Crew pane**. Crew accepts the "current state" below
> as fact, but must open the "files to read" directly and cross-check before drawing conclusions.
> Separate guesses from confirmed facts. Do not change code; **investigate and propose only**.
> Save the deliverable in this folder as `CREW_FINDINGS.md`.

## 0. Role / deliverable
- Role: independent product/engineering reviewer. Assess "can this service go out to real users as production", and propose new or improved features worth building, with priorities.
- No code changes (independent review). Put the conclusions in a single file, `CREW_FINDINGS.md`.
- No unfounded praise or criticism. Attach to each claim "which file / which behavior it was verified against".

## 1. The product in one line
A **serverless, client-only web app** that generates, saves (PNG), and shares (URL) a **grotesquely cool Halloween invitation**, with a white Kiro ghost and a Halloween pumpkin on a purple dark theme, differently each time from a combination of settings. Purposes join/notice/recruit, variable year, mood/palette/glow/parts combinations. Determinism: same settings = same result.

## 2. Current state (facts, as of 2026-11-05 — Crew must cross-check against the files)
- Code location: the root of this repository.
- Stack: single JS (ES modules), no build. Pure engine + static app. Node built-in test runner + fast-check (PBT).
- Engine (pure, no DOM/network/randomness/clock): `engine/svg.js` (deterministic SVG string), `invite.js` (validation, wording, escapeXml), `compose.js` (layers, exclusivity rules), `share.js` (URL base64url encoding), `scan.js` (safety scan).
- App: `app/` (inline SVG preview, SVG→canvas PNG, share link, localStorage, noscript, aria).
- Tests: 30 (24 unit + 6 PBT) pass. Red-team 22 inputs safe (`docs/RED_TEAM.md`).
- Deployment: S3 (private) + CloudFront OAC, captain/us-east-1. Live https://d3hl6g932302kb.cloudfront.net (judges can try it without logging in).
- Context: entry in the Kiroween 2026 hackathon (Costume Contest). 4 judging criteria, 20% each. Deadline KST 2026-12-05.
- Known limits: non-Latin (non-Latin-script) nicknames become empty after sanitize (`docs/RED_TEAM.md` G1). `a\nb`→`ab` handled silently (G2).

## 3. Files you must read (cross-check)
- `.kiro/specs/ascii-invite/{requirements,design,tasks}.md` (requirements, design, tasks, including the pivot changelog)
- `.kiro/steering/{product,tech,principles}.md`
- `engine/svg.js`, `engine/invite.js`, `engine/compose.js`, `engine/share.js`, `engine/scan.js`
- `app/index.html`, `app/main.js`, `app/style.css`
- `tests/*.test.js` (what they guarantee)
- `docs/RED_TEAM.md`, `docs/KIRO_EVIDENCE.md`, `docs/PRE_SUBMIT.md`
- Actually open the live URL and confirm behavior (if possible). Try the PNG save and share link round trip yourself.

## 4. Investigation questions (answer in this order)
### A. Production readiness (can it go out now to "real users"?)
1. Feature completeness: Does the Golden Path (settings→generate→save/share→restore from link) work without breaks? Which paths break?
2. Safety/privacy: Server risk is low because it is client-only. Even so, what information goes into the share URL, how is the nick handled, and where would a user be thrown off by PNG export?
3. Accessibility: screen reader/keyboard/contrast. What is lacking in real use besides aria-label and noscript?
4. Browser compatibility: Do the SVG filters (feTurbulence, feGaussianBlur, feColorMatrix) + SVG→canvas PNG behave the same on Safari/Firefox/mobile? (Verify if you actually can; otherwise mark "unverified".)
5. Performance: preview debounce, re-render cost, perceived speed on mobile.
6. i18n: Blanking of non-Latin nicks (G1) could be fatal for real users — how would you resolve it if this were production?
7. Operations: Are deploy/rollback/cost cap/monitoring sufficient by "real service" standards?
8. Conclusion: Classify the current state as one of **(a) sufficient for demo/hackathon use / (b) usable at small scale by real users / (c) full production needs additional work**, and give the basis.

### B. New/improved feature proposals (by real-user value)
- For each proposal: what / why (user value) / difficulty (S·M·L) / whether it violates determinism and the pure-engine principle / relation to hackathon judging (Design·Innovation).
- Idea seeds (Crew should discover more): more ghost/pumpkin variants and poses, text customization (edit title/body), additional background themes, animation (SVG SMIL/CSS, but PNG stays static), multilingual nicks (font embedding), automatic share OG image generation, calendar (.ics) attachment, QR code, multi-card layout (contact cards), print CSS, share link shortening, high-contrast accessibility mode, color-blind palettes, template gallery/presets.
- **Principle guard**: For proposals that add a server, login, or DB, state explicitly "this breaks the current serverless philosophy and is an option only". Proposals that put AI in the render path break determinism, so they are forbidden or must "state the trade-offs when proposed".

### C. Prioritization
- Sort the proposals above into **(1) high value before the hackathon deadline / (2) needed to go to production / (3) later**.
- Pick out the top 3 "small but high-impact" items worth doing before the deadline (KST 12/5).

## 5. Output format (`CREW_FINDINGS.md`)
1. One-line assessment + A8 verdict (a/b/c).
2. Production readiness table (item | status | evidence file/behavior | risk).
3. Feature proposal table (proposal | user value | difficulty | principle violation? | judging contribution | priority).
4. Top 3 recommendations before the deadline (with reasons).
5. Unverified / items needing further investigation.
- Separate confirmed facts from inferences. Do not write account IDs, keys, or internal information.
