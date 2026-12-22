@AGENTS.md

## Design system: "House lights"

- Two themes share one set of tokens in `src/app/globals.css`. Dark ("lights down") is the default; the `tixwix-lights` cookie picks the other on the server. Use token classes (`bg-card`, `text-muted-foreground`, `border-input`), never a raw colour. `tests/unit/theme.test.ts` checks contrast.
- `border` only separates. `border-input` marks a control or anything else that must be seen.
- Buttons are always the action colour. An event's own colour comes from `data-category` on a parent, then `text-event` or `border-event`.
- Build with `src/components/ui`. `StubCard` is only for a real ticket or order summary.
- Set `lang={textLang(text)}` on titles and descriptions people write, and add no negative letter spacing: both matter for Bangla.
- Look at your work in `/lab` on the dev server. Add new screens and states to `src/app/lab/screens.tsx`, then run `npm run lab:shots`. Lab routes end in `.lab.tsx` so production leaves them out. Do not add a lab `layout` file.
- `npm run test:lab` checks how those screens behave, and scans them for accessibility faults. Add a test when you add behaviour.
- The 3D hall is `src/lib/hall`: plain three.js, no React, wrapped by `src/components/seat-preview.tsx`. Decide positions and cameras in `layout.ts`, `dims.ts` and `camera.ts`, which are pure and unit tested. Seats change in place; never rebuild the scene for new availability. Add static shapes through `Kit` so that they merge: the whole hall must stay under 60 draw calls. After any change run `npm run lab:hall` and look at `.qa/hall`.
- Never add a `loading.tsx` above a public page. Its placeholder is all a visitor without JavaScript sees, and an unknown event would answer 200. Private sections have their own.
- The browser tests find controls by accessible name. Read `tests/e2e` and `tests/e2e-live` before renaming one.
