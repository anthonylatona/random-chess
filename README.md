# Daily Shuffle

One button that opens a random historical Chess.com Daily Puzzle. Vanilla JavaScript, Chromium Manifest V3, no dependencies or build step. Independent and unaffiliated with Chess.com.

## Install or update

1. Open `chrome://extensions` (or `brave://extensions` / `edge://extensions`).
2. Enable **Developer mode**, choose **Load unpacked**, and select `C:\xampp\random-chess`.
3. If already installed, click **Reload** on the Daily Shuffle extension card instead.
4. **Refresh your open Chess.com tabs** to replace the old content script.

The page button opens a random puzzle in the same tab. The popup works from any page and opens a new tab. Click again whenever you want another puzzle.

## How selection works

Version 1.2 selects a random calendar date locally and opens the public `https://www.chess.com/daily/YYYY-MM-DD` page. Each date from September 16, 2008 through yesterday UTC has an equal chance. The start is a conservative known archive date confirmed by the public API, rather than a claim about the archive's first puzzle. Today is excluded to avoid timezone/publication timing problems.

The current puzzle date is excluded when using the page button. The worker holds only the last popup URL in memory to prevent an immediate repeat; there is no visit log, stored history, completion tracking, or persistent data. There is no countdown or API request. A puzzle from a previous visit may naturally appear again.

The [official Daily Puzzle guide](https://support.chess.com/en/articles/8708990-how-does-the-daily-puzzle-work) documents choosing earlier puzzles by calendar date. The dated public page route is also returned by the official API. Selecting a date locally is normal page navigation, not a historical-date API endpoint or a guarantee by Chess.com about its URL scheme. No pages are scraped or private endpoints accessed. Chess.com still controls puzzle availability, login, and subscription access.

### Why the API was removed

The [Published-Data API documentation](https://www.chess.com/news/view/published-data-api#pubapi-random-daily-puzzle) says random results are cached for about 15 seconds. On December 6, 2026, three direct requests spaced 17 seconds apart with browser caching absent all returned the same September 16, 2008 puzzle. This reproduced the user's problem upstream of the extension. Browser cache settings alone could not establish that random selection would recover. Local date selection removes that failure entirely.

## Architecture and permissions

- `shared.js`: random date selection, current-date exclusion, strict public URL validation.
- `service.js` / `background.js`: a small navigation handler with an in-flight guard.
- `content.js`: one isolated page button on Daily Puzzle routes, restored after page replacement and client-side navigation.
- `popup.html`, `ui.js`, `ui.css`: single-action popup with loading and error states.
- `icons/`: original bundled icons.

No storage or API host permission is requested. The only site access is the static content script on `www.chess.com`, where it mounts only on Daily Puzzle routes. No backend, analytics, account access, board analysis, or move automation is included. See [Chess.com's extension guidance](https://support.chess.com/en/articles/9650547-what-is-the-pubapi-and-how-do-i-use-it).

## Tests

- `npm test`: URL safety, date boundaries, every selectable date (including leap days), current-date exclusion, repeated immediate selections, popup repeat avoidance, concurrency, and navigation-failure recovery.
- `npm run test:browser`: runs the actual popup/content scripts in isolated headless Chrome with mocked tab navigation. Requires Chrome at its default Windows installation path. The runner uses a temporary loopback server and a project-local `.test-browser` profile. Tests cover repeated clicks, loading, failure/retry, same-tab navigation, duplicate buttons, DOM replacement, and SPA transitions.

Verified on December 6, 2026: all 11 logic tests and 16 headless Chrome checks passed. These test local behavior; the browser fixture does not install the extension or prove that every historical puzzle remains accessible. Automated HEAD requests to three live dated puzzle pages were blocked with HTTP 403, so live page loading could not be verified. Live placement, actual MV3 messaging, and Brave/Edge compatibility need checking after loading/reloading the unpacked extension. The fixture can also be served manually with `python -m http.server 8766 --bind 127.0.0.1` at `http://127.0.0.1:8766/tests/browser.html`.
