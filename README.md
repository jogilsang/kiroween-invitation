# Kiroween Invitation — a haunted SVG Halloween invitation generator

> Kiroween 2026 · Category: **Costume Contest** · Built with **Kiro**

**One line:** Decorate a white Kiro ghost and a pumpkin in a dark, glowing Halloween theme, and the app turns your settings into a polished SVG invitation you can save as an image or share by link — no server, no account.

**Model says, code decides.** No AI or randomness is in the render path. The same settings always produce the same SVG, byte for byte. Input validation, layer rules, and the pre-share safety scan are all enforced by code constants, not by a model.

> Note: this project was called ASCII Invite until 2026-11-08. It began as an ASCII-art generator and pivoted to vector SVG for a grotesque, glowing look, so it is now Kiroween Invitation. See `docs/KIRO_EVIDENCE.md`.

---

## Judge's 1-minute try

**Live:** https://kiroween-invitation.chogilsang.net (no login needed)

1. Open the live URL (or run locally, below).
2. Click one of the six **looks** (try *Pirate Crypt*), or press **Remix the look**.
3. Type a name (Korean works), and fill in a date such as `Oct 31`, a time such as `7 PM`, and a place.
4. Change the **export size** (square, story 9:16, wide 16:9), then **Save as image**.
5. Click **Add to calendar (.ics)** to download a calendar entry, or **Copy share link** (or **Share** where your browser has a share sheet).
6. Open the link in a new tab: you see what the person who received it sees, the **receiver view**. It shows the exact same invitation, a days-to-go countdown, Add to calendar, Make your own, and Edit this invitation (which opens the editor with the same settings).

What you can combine: 3 purposes, 8 moods (uneasy, screaming, hollow, wink, sleepy, surprised, blush, joy), 3 palettes, 2 glow levels, 11 Halloween assets with 6 colors each, 4 costumes, 4 backdrop scenes, 3 export sizes. Everything runs in your browser; nothing is sent to a server.

Receiver view details: it appears only when the link decodes; the countdown shows only for a readable date that is today or later; the page title becomes "<name>'s invitation"; on a narrow screen (760 px or less) the preview comes first; the entrance animation is CSS only and is off under `prefers-reduced-motion`. Opening it on a real phone, Safari and Firefox is not verified.

The ghost is alive on `main`: it floats, blinks and breathes (`engine/pose.js`, still under `prefers-reduced-motion`), squashes when pressed and stretches or squashes when dragged (`engine/spring.js`). **Save as GIF** encodes one seamless loop in a Web Worker (`engine/gif.js`, 720 px cap, one smaller retry). Music is off until you tap the toggle: three CC0 tracks (`assets/audio/LICENSES.md`) plus sound effects synthesized in code. Not yet verified on a real phone, Safari or Firefox. Tap the ghost's head or face to change its costume or expression, drag stickers in the preview, save a round avatar, and share it all as a v2 link (`.kiro/specs/kiroween-invitation/tasks.md`, PW7-PW10); phone touch feel is not yet checked by a human.

## Run locally

```bash
# Tests (pure functions, no browser) — Node 22.12+. 312 tests on 2026-11-11 (integration branch).
# Run npm install first: some tests use fast-check.
node --test

# Property-based tests
npm install          # installs fast-check (dev only)
node --test tests/pbt.test.js

# Serve the app
# serve the repository ROOT (app/ imports ../engine/), then open /app/
python3 -m http.server 8137
# then open http://localhost:8137/app/index.html
```

## How it works (engine / app split)

- `engine/` — pure functions, no DOM, no network. Deterministic SVG rendering (`svg.js`), motion (`pose.js`, `spring.js`), GIF encoder (`gif.js`), sound-effect plans (`sfx.js`), layer composition, invite text, share encode/decode, safety scan. Runs under Node for tests and PBT.
- `app/` — the screen. Calls the engine only; holds UI state, inline SVG preview, SVG→canvas PNG export, animation loop, GIF worker, audio playback, clipboard.
- `.kiro/` — Kiro specs, hooks, steering, and custom agents used to build this (required by Kiroween; see `docs/KIRO_EVIDENCE.md`).

## Architecture

Static hosting only: Route 53 alias, CloudFront with Origin Access Control, a private S3 bucket and an ACM certificate (`deploy/template.yaml`). Everything else runs in the visitor's browser.

![Architecture diagram](docs/kiroween-invitation-architecture.drawio.png)

Editable source: `docs/kiroween-invitation-architecture.drawio` (open in draw.io).

## Kiro usage

Built with Kiro (spec, steering, hooks, custom agents, property-based tests; hooks fire under `kiro-cli --v3`, not on the default 2.x CLI engine we tested, and custom agents have write permissions enforced at the tool level; see `docs/KIRO_EVIDENCE.md` for what was and was not observed) and independently reviewed by Kiro Crew; its findings and how they were closed are in `docs/KIRO_AND_CREW_STORY.md`.

See `docs/KIRO_EVIDENCE.md` for dated evidence of specs, hooks, steering, custom agents, and property-based testing.

## License

MIT — see `LICENSE`.
