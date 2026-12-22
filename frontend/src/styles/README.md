# styles

Styles for the whole site.

- `tokens.css`: design tokens (named values for colors, fonts, spacing, and so on)
- Use a token with `var(--name)` in any CSS file
- If you need a value that isn't a token yet, add it to `tokens.css` instead of typing it into a component
- Dark mode: the bottom of `tokens.css` swaps in dark colors when the computer is set to dark mode. It only applies inside an element with the class `dark-mode-ok`, so a page only turns dark once it has a dark design
