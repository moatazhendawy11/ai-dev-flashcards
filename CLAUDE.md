# CLAUDE.md

This file gives Claude Code guidance for working in this repository.

## Project overview

A small web app built with **only HTML, CSS, and JavaScript**. It is a static
site hosted on **GitHub Pages**.

## Hard constraints

- **No server, no backend, no database.** All persistence happens in the
  browser (e.g. `localStorage`, `sessionStorage`, or IndexedDB).
- **No frameworks or libraries** (no React, Vue, jQuery, Bootstrap, Tailwind
  build, etc.). Write plain HTML, CSS, and vanilla JavaScript.
- **No build step.** No bundlers, transpilers, npm scripts, or package
  managers required to run the site. Opening `index.html` directly (or
  serving the folder as static files) must be enough to use the app.
- **No `<script type="module">`-only architectures that require a dev
  server** — keep it simple enough to work via `file://` or plain static
  hosting, since GitHub Pages just serves static files.
- Do not add a `package.json`, bundler config, or CI build pipeline unless
  the user explicitly asks for one — it would violate the "no build step"
  requirement.

## Structure conventions

- Keep the app as flat, plain static files: `index.html`, `style.css`,
  `script.js` (split further only if the app grows large enough to warrant
  it).
- All data the app needs to remember between visits belongs in browser
  storage, not in any external file or service.

## Visual / design standards

- **Responsive down to 375px wide, up through at least 1280px.** Nothing may
  overflow horizontally or become inaccessible/hidden at either end. Check
  narrow-width layouts whenever a new UI element is added (flex-wrap, avoid
  fixed pixel widths, keep text wrapping instead of truncating critical
  content).
- **Buttons must look like buttons and inputs like inputs.** Visible border
  and/or background, clear hover and disabled states, adequate padding —
  never bare unstyled `<button>`/`<input>` elements.
- **Deliberate spacing.** Use consistent padding/gaps (the existing rem-based
  scale) so the page reads as designed, not like an unstyled HTML dump.
- **Text must stay readable on its background** — check contrast whenever a
  new color is introduced, especially against the dark theme surfaces.
- **Aesthetic: minimal, "Berlin techno club" mood, in both a dark and a light
  theme.** Dark is the default: near-black background (`--bg`), dark card
  surfaces (`--surface`/`--surface-2`). Light is a proper alternate theme
  (off-white background, white surfaces, darkened semantic colors for
  contrast), not an afterthought — both are defined as CSS custom properties
  on `:root` (dark) and `[data-theme="light"]` (light overrides), so new UI
  must be styled with `var(--...)` tokens rather than hardcoded colors, or it
  will break in one theme. A single lime/acid accent (`--accent`) is used
  sparingly for primary actions and active states in both themes, plus a
  small set of neon-but-muted semantic colors for status
  (`--known`/`--unknown`) and difficulty (`--diff-easy`/`--diff-medium`/
  `--diff-hard`). Uppercase + letter-spacing on short UI chrome (nav, button,
  badge, label text) for an industrial/flyer feel; keep actual card content
  (questions/answers) in normal case for readability. Don't reintroduce
  colorful gradients — stay within this palette (in either theme) when adding
  new UI.
- **Theme toggle persists.** The user's light/dark choice is saved to
  `localStorage` (`ai-dev-flashcards-theme`) and re-applied via an inline
  blocking script in `<head>` (before `style.css` loads) to avoid a
  flash-of-wrong-theme on reload. Keep that inline script in sync with
  `script.js`'s theme logic if either changes.

## Data model & localStorage keys

- `ai-dev-flashcards-deck` — the card array. Each card: `{ id, question,
  answer, difficulty, deck, sr }`, where `sr = { ease, interval, reps, due,
  totalReviews }` drives spaced repetition (SM-2: `ease` starts at 2.5 and
  is clamped to a 1.3 minimum, `interval` is whole days, `due` is a
  `YYYY-MM-DD` string, `reps` is *consecutive correct* reviews so it resets
  to 0 on a fail, `totalReviews` counts *all* attempts and is what
  distinguishes "New" — never attempted — from "Learning" — attempted but
  not yet mastered). A card is "Mastered" once `interval >= 21` days.
  `normalizeCard()` in `script.js` is the single migration path for old
  shapes (a legacy `status: "known"/"unknown"` field, or an `sr` object
  missing `totalReviews`) — `loadCards()` always writes the migrated result
  straight back to storage so the persisted data and the in-memory `cards`
  array never drift apart. Extend `normalizeCard()`, not ad hoc checks
  elsewhere, if the shape changes again.
- `ai-dev-flashcards-stats` — `{ log: { "YYYY-MM-DD": { total, correct } } }`,
  one entry per day a review happened. Streak/accuracy/chart are all derived
  from this at render time in `renderStats()`, nothing is pre-aggregated.
- `ai-dev-flashcards-theme` — `"light"` or `"dark"`.
- **Date math must go through `todayStr()`/`addDays()`/`daysBetween()`** in
  `script.js`, never raw `Date` arithmetic. `todayStr()` reflects the user's
  *local* calendar day; `addDays`/`daysBetween` work in UTC internally on
  parsed `Y-M-D` parts purely to keep calendar-day math immune to timezone
  offset and DST — mixing local-time parsing with `toISOString()` output
  (the original implementation) silently shifted due dates by a day
  depending on the system's UTC offset, which broke the review queue.
- Decks are freeform strings, not a separate managed list — `getDeckNames()`
  derives the set from whatever cards currently have. Don't add a decks
  table/store; keep deriving.

## Feature conventions

- **"Type my answer" mode** (`type-answer-toggle`) is an optional Review UI
  mode, not a per-card data field — it applies uniformly to whatever card is
  showing. Typing a response and submitting (Enter or the Check button)
  reveals the card and shows what you typed next to the correct answer for
  self-comparison (`your-answer-block`); it never auto-grades. Any code path
  that advances/changes the current card (next/prev/mark/shuffle/deck or due
  filter change/re-entering Review) must call `resetTypedAnswer()` alongside
  resetting `isFlipped`, or a stale typed answer will bleed into the next
  card.
- **Review queue defaults to due cards only** (`sr.due <= today`), oldest
  due first; the "Due only" checkbox and the "Review anyway" fallback button
  (shown only when due-filtering produced an empty queue but cards exist)
  are the escape hatches. Marking a card via `markCurrent(quality)` runs
  SM-2 (`quality` 5 = Known, 2 = Still Learning) and re-renders from the
  live due-filtered deck, which is what makes answered cards fall out of
  the queue automatically — don't reintroduce manual index-increment logic.
- **Delete uses an undo toast, not `window.confirm`** (`showUndoToast()`,
  6-second window) — the card is actually removed from `cards`/storage
  immediately and spliced back in on Undo. Import's merge-vs-replace choice
  still uses `window.confirm` since it's a one-off decision, not a
  reversible-by-default action.
- **Import parsing lives in `importCardsFromJsonText(text)`**, kept separate
  from the file-input's `change` handler on purpose — it's the seam to hook
  in tests or alternate input sources without touching DOM wiring.
- **Bulk add format is `Question | Answer` per line** — one pipe-delimited
  pair per line, malformed lines are skipped and reported, not silently
  dropped or fatal.
- **PWA files** (`manifest.json`, `service-worker.js`, `icon.svg`) sit
  alongside the app files, referenced with relative paths so they work
  under any subpath (e.g. GitHub Pages project sites). Service worker
  registration is guarded to `https:`/`localhost` only — it intentionally
  no-ops on `file://` rather than throwing.

## Testing / verification

- There is no test framework and none should be added unless asked.
- Verify changes by opening `index.html` in a browser and exercising the
  feature manually. For anything touching scheduling/dates, also check
  behavior isn't timezone-dependent (see the date-math note above) — that
  exact bug previously hid behind "looks fine in code review."
- Headless-Chrome + Chrome DevTools Protocol (driven via a PowerShell
  `ClientWebSocket`, since this environment has no Node/Python) is the
  established way to drive real interactions for verification when asked
  to test in Chrome. `DOM.setFileInputFiles` is unreliable/hangs in this
  Chrome build — to test a file `<input>`, construct a real `File` via
  `DataTransfer` and assign it to `input.files` directly in page-context JS
  instead.
