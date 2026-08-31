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

## Testing / verification

- There is no test framework and none should be added unless asked.
- Verify changes by opening `index.html` in a browser and exercising the
  feature manually.
