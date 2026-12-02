# Kiro Crew Findings — ASCII Invite production readiness & feature proposals

> Independent product/engineering review. As instructed in `docs/CREW_RESEARCH_BRIEF.md`, no code was changed;
> only investigation and proposals were done. Every claim notes which file or behavior it was checked against.
> **[verified]** = checked directly by reading a file or running a command. **[inferred]** = a judgment that could not be confirmed from code.
> Written by Kiro Crew, 2026-11-05. No internal information other than account IDs, keys, and URLs is included.

---

## 1. One-line assessment + verdict

A well-built client-only web app whose determinism, pure engine, and safety handling are solidly backed by tests and red-teaming,
and it can ship as-is as a hackathon entry. Two points would block "real-user production", though: the `hat`/`horns` decorations the UI exposes
actually draw nothing, and i18n (non-Latin nicknames) disappears into an empty value.

**A8 verdict: (a) sufficient for demo/hackathon use.** To reach (b) small-scale real use, the two P0 items below (hat/horns, i18n)
must be resolved first. See sections 2 and 4 for the basis.

---

## 2. Production readiness table

| Item | Status | Evidence file / behavior | Risk |
|---|---|---|---|
| Golden Path (settings→generate→save→share/restore) | [verified] works | `node --test` 30/30 pass; `test_open_shared_link_restores` (share.test.js) verifies restore yields the same SVG; direct encode→decode round trip `roundtrip equal: true` (executed) | Low |
| Determinism (same settings = same bytes) | [verified] guaranteed | `test_deterministic_bytes` (svg.test.js), PBT 250 runs (pbt.test.js); `svg.js` has no `Math.random`/`Date.now`, uses only the `deriveSeed` FNV-1a seed | Low |
| Input validation / safety | [verified] strong | `normalizeConfig` (invite.js) falls back on every enum, clamps year, sanitizes nick; `scan.js` blocks script/PII/banned content; `docs/RED_TEAM.md` 22 inputs PASS | Low |
| SVG tag injection prevention | [verified] double defense | `sanitizeNick` allow-list + `escapeXml` (invite.js); PBT "no unescaped < from nick" (pbt.test.js) passes | Low |
| **hat / horns decorations** | [verified] **nothing drawn (bug-like gap)** | `ghost()` in `svg.js` has no hat/horns render code; `compose.js` has `DECORATION_PARTS=["hat","horns","moon","bats"]` but only moon/bats are drawn. When hat is selected, the only thing that changes is fog `seed="24"→"71"` (not a drawing) | **Medium** — decorations the UI promises do not appear, confusing users |
| i18n (non-Latin nicknames) | [verified] treated as empty | `NICK_ALLOWED=/[^0-9A-Za-z \-_.!?]/g` (invite.js) strips all Korean, Japanese, and emoji; `docs/RED_TEAM.md` A14 (emoji→"")·G1 | **Medium** — Korean/Japanese handles vanish. Fatal for production |
| nick length UI mismatch | [verified] silent truncation | `app/index.html` has `<input id="nick" maxlength="40">` while `NICK_MAX=24` (invite.js). Entries of 25–40 characters are accepted but silently clamped | Low–Medium — users do not know why it is cut at 24 characters |
| Accessibility | [verified] decent baseline, room to improve | SVG `<title>`+`aria-label` (svg.js), preview `role="img"`, `aria-live` hint, noscript present. `#purpose` is `role="radiogroup"`/`role="radio"`, but the code has no arrow-key movement or `tabindex` handling (`main.js` binds only click) | Medium — keyboard-only users have difficulty switching purpose [inferred] |
| Color contrast | [inferred] mostly sufficient, not measured | Dark background + white ghost gives strong contrast. But the footer `opacity="0.55"` and the `--muted:#9a7fb8` label have not been measured against WCAG AA | Low — measurement needed |
| Browser compatibility (SVG filter→canvas PNG) | [unverified] | `feTurbulence`/`feGaussianBlur`/`feColorMatrix` + `canvas.toDataURL`. Cannot be verified with Node tests. `PRE_SUBMIT.md` mentions only "headless render"; no Safari/Firefox/mobile cross-check recorded | Medium — inline SVG with no external resources makes `toDataURL` tainting unlikely on Safari, but filter rendering differences are possible [inferred] |
| Performance | [verified] lightweight | SVG length ~6.7K–8.4K characters (executed), preview 60ms debounce (`onInput` in `main.js`), zero runtime dependencies. Re-render replaces `innerHTML` wholesale, but it is a single node so it is cheap [inferred] | Low |
| Share URL information | [verified] transparent | `share.js` base64url(JSON) contains only purpose/year/nick/parts/mood/palette/glow. Nothing stored on a server. Sample param length 124 characters (executed) | Low — users must be aware that the nick is exposed in the URL in plain text (base64) |
| Operations (deploy/cost/rollback) | [verified] adequate, no monitoring | `deploy/template.yaml` private S3+CloudFront OAC, `PriceClass_100`, `delete-after` tag, teardown script present. Live 200 confirmed (curl). No cost cap, alarm, or dashboard in the template | Low (hackathon) / Medium (real service) |
| Live site | [verified] running | `https://d3hl6g932302kb.cloudfront.net/` 200 text/html, `/main.js` 200, `/engine/index.js` 200 (curl executed) | Low |
| dist/app sync | [verified] matches | `diff` shows only the import path (`../engine`→`./engine`) differs, as `stage.mjs` intends. `engine/svg.js` is identical to dist | Low |
| SPA fallback side effect | [verified] present | `template.yaml` rewrites 403/404 to `/index.html` 200, so `/favicon.ico` returns **200 + HTML** (curl executed). Every nonexistent path responds with the app HTML | Low — but OG crawlers and favicon requests receive HTML |

---

## 3. Feature proposal table

| Proposal | User value | Difficulty | Principle violation? | Judging contribution | Priority |
|---|---|---|---|---|---|
| **Actually draw hat/horns** | Delivers the decorations the UI promises (currently draws nothing) | S–M | None (determinism kept, add pure paths to `ghost()`) | Design · completeness | (1) before deadline |
| **Correct nick input to maxlength=24 + truncation notice** | Removes silent truncation, makes expectation match result | S | None (one line of HTML + hint) | Completeness | (1) before deadline |
| **Render non-Latin nicknames (embed a font or allow Unicode)** | Prevents losing Korean/Japanese handle users (G1) | M–L | None, but safety/size trade-offs must be stated | Innovation · inclusivity | (2) production |
| Text customization (edit title/body) | Free-form wording for the invitation purpose | M | None (reuse the sanitize/escape/scan path) | Design · Innovation | (2) production |
| Keyboard navigation for the purpose radio | Accessibility for keyboard users | S | None (add only a keydown handler in `main.js`) | Design (accessibility) | (1) before deadline |
| Add high-contrast / color-blind palettes | Accessibility and visual diversity | S–M | None (add enums to `PALETTES`) | Design · Innovation | (2) production |
| Automatic OG image (one static representative PNG) | Share-link preview thumbnail | S | None (one static image, unrelated to determinism) | Presentation | (2) production |
| More ghost/pumpkin variants and poses | Combination variety, strengthening the core differentiator | M | None (enums, pure paths) | Innovation · Design | (2) production |
| Calendar `.ics` attachment / QR code | Practical usefulness as a real invitation | M | None (can be generated client-side) | Innovation | (3) later |
| SVG animation (SMIL/CSS, PNG stays static) | Immersion in the preview | M | Determinism can be kept, but the static PNG path must be separated explicitly | Design | (3) later |
| Print CSS / multi-card layout | Physical printing | M | None | — | (3) later |
| Template gallery / presets | Overcomes the blank screen, quick start | S–M | None (array of preset configs) | Design | (3) later |
| Shorten share links | URL from 124 characters to something short | M | **Requires a server → violates the serverless philosophy**. An option only | — | (3) later |
| Server/login/DB (saved gallery, etc.) | Persistent storage, accounts | L | **Violates the philosophy** (product.md "Out of scope"). An option only | — | Not recommended |
| Put AI in the render path | Automatic design | — | **Forbidden** (breaks determinism and PBT, principles.md) | — | Forbidden |

---

## 4. Top 3 recommendations before the deadline (KST 2026-12-05)

1. **Actually draw hat/horns (or remove them from the UI)**
   Right now clicking the checkbox only changes the fog seed and no hat or horns appear ([verified] no render code in `svg.js`,
   at runtime only the seed changes 24→71). A judge who clicks it will see this "broken promise" immediately, so it is
   the biggest risk to the Design score. Drawing them also increases combination variety (the core differentiator). If both are hard,
   at minimum removing the UI checkbox so expectation matches result is the safe option. Difficulty S–M.

2. **Correct nick `maxlength` to 24 + add a "max 24 characters" notice**
   `app/index.html` accepts up to 40 characters, but the engine silently truncates to 24 ([verified] maxlength=40 vs NICK_MAX=24).
   It is an S-difficulty change, one line of HTML and one line of hint, and it removes user confusion right away.

3. **Keyboard navigation for the purpose radio**
   It declares `role="radiogroup"` but `main.js` binds only click ([verified]), so keyboard users cannot change
   purpose with the arrow keys. A keydown handler plus a few lines of roving `tabindex` directly contributes to the accessibility Design score.
   Difficulty S.

All three stay within determinism, the pure engine, and the serverless philosophy, and finish inside the "model says, code decides" principle.

---

## 5. Unverified · items needing further investigation

- **Cross-browser compatibility [unverified]**: Not verified whether `feTurbulence`+`feGaussianBlur` rendering and the
  `SVG→canvas→toDataURL` PNG match Chrome on Safari/Firefox/iOS/Android devices. Cannot be confirmed with Node tests. Real-device /
  BrowserStack captures are needed. (`PRE_SUBMIT.md` mentions only headless render)
- **Color contrast WCAG AA [unmeasured]**: Low-contrast candidates such as the footer `opacity=0.55` and the `--muted` label have not been measured.
- **Actual PNG export behavior [unverified]**: The canvas path in `savePng` (main.js) uses browser APIs, so it cannot be
  confirmed from code alone. `RED_TEAM.md` also states "verify manually in a browser". Checking for a tainted canvas on Safari in particular is recommended.
- **Share link length and platform limits [inferred]**: The 124-character sample (executed) is fine on most messengers, but the upper bound for a very long nick +
  option combination has not been measured.
- **Runtime console errors on the live site [unverified]**: A 200 and asset loading were confirmed with curl, but actual browser console
  errors (a favicon 404 per earlier records) were not re-checked in a browser during this investigation.
- **P1–P11 in tasks.md are all unchecked `[ ]` [verified]**: The body and evidence suggest they were completed, but the checkboxes
  are not filled in. Judged to be only a document-consistency issue (no functional impact), but a human check before submission is recommended.

---

### Summary of verified facts vs inferences
- **[verified]**: 30 tests pass, determinism/validation/safety/red-teaming, hat/horns not rendered, nick maxlength mismatch,
  live 200, dist/app sync, share round trip, SPA 404→index rewrite, no og:image.
- **[inferred]**: perceived performance, adequacy of color contrast, Safari filter rendering differences, scope of keyboard accessibility impact.
- **[unverified]**: real-device / other-browser rendering, actual PNG save, WCAG measurement, live console errors.
