# styles

Styles for the whole site.

- `tokens.css`: design tokens (named values for colors, fonts, spacing, and so on)
- Use a token with `var(--name)` in any CSS file
- If you need a value that isn't a token yet, add it to `tokens.css` instead of typing it into a component
- Colors by meaning: `--cal` teal, `--budget` blue, `--protein` pink, `--carbs` yellow, `--fat` orange, and `--over` red. Don't use one for anything else
- Edges: `--border-hairline` for a card's edge, `--border-control` (3:1) around anything to type in or press
- Corners: `--radius-xs` to `--radius-2xl`. Something inside a rounded box gets the box's radius minus the gap: set `--radius-outer` and `--pad` on the box, then `calc(var(--radius-outer) - var(--pad))`
- Dark mode: the bottom of `tokens.css` swaps in dark colors on every page when the theme is dark (`src/lib/theme.js`: Settings > Display, or the device's setting). Use tokens instead of plain colors, and new styles turn dark by themselves
- High contrast: `<html data-contrast="high">` when Settings > Display says so, or the device asks for it. Its colors are at the bottom of `tokens.css`, everything else (edges, stripes, focus rings) is in `contrast.css`
  - Text needs 7:1 against its background; the edge of a control and the parts of a chart need 3:1
  - A new card or control needs an edge: add its class to the list at the top of `contrast.css`
  - Don't let color alone say something: "over" is also in words, and a day ahead is dashed
- Three kinds of data look different everywhere:
  - Known: a plain number
  - Not known: hatched (`--unknown`), with "unknown" or "up to $8 left" in words. Never 0. The week strip's bars only use its key's two colors, so there it's the words alone
  - A student's guess: a dashed edge, with "~"

## Motion

- Three speeds: `--motion-fast` (hover), `--motion-base` (a state changes) and `--motion-sheet` (a panel opens; closing uses `--motion-sheet-out`), with `--ease-out` or `--ease-exit`
- Numbers count to their new value with `useCount()` (`--motion-count`); rows and bars that arrive together start `--motion-step` apart
- In JavaScript use `play()` and `timing('sheet')` from `lib/motion.js`: they read the same tokens
- Reduced motion is handled once, in `tokens.css`: the speeds become almost 0. Components don't need their own rule
- Animate `transform`, `opacity` or `clip-path`. Animating a width or height makes the browser lay the page out on every frame
- Hover, focus and press belong in CSS, not in React state
