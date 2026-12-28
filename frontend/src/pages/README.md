# pages

Full screens of the app, like the home screen or the settings page.

- One `.jsx` file per page, named with a capital letter (`Name.jsx`)
- Pages are mostly made of components from `components/`
- After making a page, add a route for it in `App.jsx` so users can get to it

`Dashboard.jsx` and saving:

- Every change to a day's meals goes through `change()`. It shows at once and waits in a list (`lib/useWriteQueue.js`) until the account has it
- Changes are sent one at a time, in order. The list is kept in the browser, so a change made offline is sent later, even after a reload
- A day that couldn't be loaded shows "–" and Retry, never 0 or "nothing logged"
- "Today" is the date in San Diego (`lib/useToday.js`), whatever the device says
