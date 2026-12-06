# Daily Shuffle

A small Chromium Manifest V3 extension with one job: open a random Chess.com Daily Puzzle. Independent and unaffiliated with Chess.com. Vanilla JavaScript, no build step or dependencies.

## Install or update

1. Open `chrome://extensions` (or `brave://extensions` / `edge://extensions`).
2. Enable **Developer mode**, choose **Load unpacked**, and select `C:\xampp\random-chess`.
3. If already installed, click **Reload** on the Daily Shuffle extension card instead.
4. **Refresh your open Chess.com tabs** so they use the new page button.

Click **Random Daily Puzzle** on a Daily Puzzle page to open the API's result in the same tab. The extension popup works from any page and opens a new tab.

## Simple random selection

There is no visit history, completion tracking, repeat-puzzle warning, or second confirmation button. Every valid random result opens, including puzzles you have seen before. Version 1.1 removes the old history interface and discards the old stored history automatically when its worker starts.

The official API can cache a random result for about 15 seconds. After a request, the button shows a countdown before another request is allowed. It does not keep reopening a locally cached puzzle or loop through repeat warnings. Once the countdown finishes, clicking makes a fresh API request. The server may still choose the same puzzle; it opens normally.

Only an API cooldown timestamp is held in `chrome.storage.session` to coordinate the popup, puzzle tabs, and worker restarts. No puzzle URLs or activity log are stored. The session cooldown resets when the browser restarts. Requests are serialized, time out after 12 seconds, and respect longer cache lifetimes and `Retry-After` headers. Network or API failures show a message and allow another attempt after the cooldown.

## Architecture

- `background.js` / `service.js`: public API request, shared cooldown, validation, tab navigation.
- `shared.js`: strict HTTPS Daily Puzzle URL validation, response parsing, and cache-header handling.
- `content.js`: one isolated page button, restored after DOM replacement and client-side navigation; only shown on Daily Puzzle routes.
- `popup.html`, `ui.js`, `ui.css`: single-action popup with loading, countdown, and error states.
- `icons/`: original bundled icons.

Only `storage`, access to `api.chess.com`, and a content script on `www.chess.com` are requested. There is no backend, analytics, scraping, account access, board analysis, or move automation. Navigation uses the actual URL returned by `https://api.chess.com/pub/puzzle/random`, restricted to valid `https://www.chess.com/daily/YYYY-MM-DD` pages. No dates or private endpoints are guessed. Chess.com controls access to its puzzle pages.

Official references: [Published-Data API](https://www.chess.com/news/view/published-data-api#pubapi-random-daily-puzzle) and [API / extension guidance](https://support.chess.com/en/articles/9650547-what-is-the-pubapi-and-how-do-i-use-it).

## Tests

Run `npm test` with Node 22+. The regression tests specifically check that old history and the same repeated API result cannot block opening a puzzle; that cooldowns expire; and that failures recover without a stuck request lock. They also cover unsafe URLs, concurrent requests, service-worker recreation, HTTP/network/JSON failures, and rate limiting.

For browser checks, serve the folder with `python -m http.server 8766 --bind 127.0.0.1` and open `http://127.0.0.1:8766/tests/browser.html`. This uses the actual popup and content scripts with mocked extension APIs and a controlled clock. It checks direct opening of repeats, countdown recovery, shared cooldowns on newly opened pages, duplicate injection, and SPA navigation.

These fixtures do not install the extension. Actual MV3 behavior and live Chess.com placement must be checked after loading/reloading the unpacked extension. Brave/Edge compatibility requires a manual check in those browsers.
