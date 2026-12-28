# components

Reusable pieces used in more than one place, like buttons, cards, and the navigation bar.

- Each component gets its own folder, named with a capital letter (`Name/`)
- Inside the folder, make a `.jsx` file and a `.css` file with the same name (`Name.jsx`, `Name.css`)
- Use props for anything that changes each time the component is used
- Style components with tokens from `styles/tokens.css`, not typed-in colors or sizes
- Check this folder before making a new component, in case it already exists

Ones to reuse:

- `Modal`: every popup. It makes the page behind it unreachable, keeps focus inside, and closes with Escape. A double-click that opens one never lands in it (`onDoubleClick` says it happened). Add `modal-sheet` to the class name and it comes up from the bottom on phones
- `Glass/`: the slider, the switch and the row of options (tabs, Daily / Weekly)
- `.step-btn` (`QuantityControls.css`): every round − and + button
- `.retry`: the button beside something that couldn't load or save
- `Toast`: messages. Give one an `undo` and it gets an Undo button
- `Icon`: one set, one line width
