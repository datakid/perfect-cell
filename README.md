# Perfect Cell

An offline, single-file solver that reads plain lines: equations, goals and limits in, answers out.

## Entry
- `dist/perfect-cell.html` is the whole app as one file (HTML, CSS and JS inline, no dependencies). It opens from disk. Rebuild it with `node tools/build.mjs`.
- `index.html` is the development entry. It loads `src/` as modules, so it needs a server: `node tools/serve.mjs`.
- `node tools/check.mjs` runs the checks. `legacy/index.html` is the locked copy of the original single-file app.

## Features
- Plain-line sheet editor with live per-line results, examples menu, spec dialog and answer copy.
- Engine: exact simplex with branch and bound for linear sheets, Levenberg-Marquardt and augmented Lagrangian with BFGS for the rest, independent audit and a trust label on every answer.
- Two skins (Sharp, Soft), each in Auto, Light and Dark.
- One brand mark (the sharp cell icon) for both skins, in the header and as the favicon.
- The mark traces itself on load and on every solve. The favicon plays the same animation and takes its colours from the active skin and theme.
- Reduced-motion preference is respected.

## Polish pass
- Surfaces: layered shadows, top-edge highlight, background grain, accent glow under the answer cell.
- Sheet: active line number, error lines flagged in the gutter, focus ring on the card, results dim only on slow solves.
- Answer: values animate only when they change; the cell handle repeats the brand motion.
- Plot: baseline, gradient area, halo on the answer point, strokes stay crisp at any width.
- Examples menu: numbered, arrow-key navigation, hidden items no longer reachable by Tab.
- Spec dialog: sticky header, built/next count with progress rule, Close button.
- Copy: every message shortened and made impersonal.
- Copy button no longer copies placeholder values for unconstrained names.

## Storage
- `localStorage` only: `pc.sheet`, `pc.prev`, `pc.theme`, `pc.skin`.

## Not built yet
- The items marked "next" inside the in-app Spec dialog.
