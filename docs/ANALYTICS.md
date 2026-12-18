# Analytics (Google Analytics 4)

Status (2026-12-12): **published** (live on nascentsoftware.com/chinese-checkers/, PR #1, asset 20261212a; live hits to G-MLQM8J8CDP verified). GA property created and custom dimensions/metrics **registered** (2026-12-12). Dashboard: see "Dashboard" below.
Update 2026-12-18: anonymous **player ID** plus per-game count metrics added (assets 20261218a, extension 1.1.0) for a per-player dashboard like Tic Tac Revenge's.

## Player ID (per-player dashboard)
- `player.js` (loaded first, both builds) creates a random anonymous ID like `PW2SHP2AM` (P + 8 characters) on first visit, keeps it in localStorage `cc-player`, and exposes it as `window.CC_PLAYER_ID`.
- Website: `analytics.js` sends it as the GA **user property** `player_id` (`gtag('set', 'user_properties', ...)`). Extension: `extension/analytics.js` adds `user_properties.player_id` to every Measurement Protocol request. `main.js` also puts `player_id` on every event.
- It identifies a **browser / extension install**, not a person. No personal data.
- Registered as the user-scoped custom dimension **Player ID**.

## Setup
- Property: **"Chinese Checkers"** (GA account nascentsoftware 362063361, property **569267137**). Web stream "Chinese Checkers Web" (stream 16531358923, `https://nascentsoftware.com`), measurement ID **G-MLQM8J8CDP**. Settings: US, Los Angeles time, USD, Games, Small; objectives: web traffic, engagement & retention. One property per game: Zen Triangle 497513431 (G-0FL4KNG3EN) and Tic Tac Twist 569255835 (G-48VQECMGVK) have their own. Never reuse another game's ID.
- Uses the plain gtag.js G- ID. During stream setup GA offered to reuse the Zen Triangle tag found on the site, then a GTM container (GTM-KCN5VNPT); both were declined (never published).
- Transport lives in `analytics.js` (a file, not an inline `<script>`, so `index.html` also works in the Chrome extension). On the website it loads gtag.js **only on `nascentsoftware.com`**. Elsewhere `gtag()` just appends to `window.dataLayer` (nothing is sent), so local testing never pollutes the reports.
- `?analytics=debug`: on any host, logs each event to the console; on the live site it also sets `debug_mode`, so the browser shows up in GA Admin → DebugView.
- Events: the "analytics" section of `main.js` (`track`, `trackGameStart`, `trackGameEnd`, `trackAbandoned`), plus hooks in `resetGame`, `handleInput`, `endGame`, `nextTheme` and the share buttons. Keep this file in sync with it.

## Chrome extension (same property, `platform: extension`)
Decision 2026-12-12: the Chrome Web Store build reports to this same property; every event carries `platform` (`web` / `extension`), registered as the **Platform** dimension.
- MV3 forbids gtag.js (remote code), so the extension build (`tools/build-extension.sh`) packages `extension/analytics.js` as `analytics.js`. It defines `gtag()` and posts each event to the **GA4 Measurement Protocol** (`/mp/collect`, `navigator.sendBeacon`, no extension permissions). `main.js` is identical in both builds.
- The Measurement Protocol collects nothing automatically. The sender adds a `page_view` on open, `session_id` (new after 30 min idle), `engagement_time_msec` (foreground time since the last event), `language`, `screen_resolution`, and an anonymous `client_id` in localStorage `cc-cid`. Expect fewer automatic fields than the website (e.g. check that country appears in Realtime).
- Needs a **Measurement Protocol API secret** (stream → Measurement Protocol API secrets). It ships inside the extension, so anyone can read it; worst case is junk events, and the secret can be rotated.
- `?analytics=debug` logs and marks events `debug_mode`; `?analytics=dry` logs without sending. The build fails if the package contains gtag.js, and warns while the secret is unset.
- Store listing: data usage must declare analytics (no longer "collects nothing"), and the listing needs a privacy policy URL.

## Collected automatically by GA (no code)
Website only (gtag.js); the extension sends what is listed above. Country/city (from IP; GA does not store the IP), device category, OS, browser, screen size, language, new vs returning user, sessions, engagement time, page views, traffic source.

## Game events (all carry `game_name: "Chinese Checkers"` and `player_id`)
A game "starts" on the **human's first move**. Page loads, setting changes and the computer's opening move (when the human plays second) are not counted. **Simulated wins** (the hidden test trigger) send no `game_end` or `log_share`.

Every event also carries `platform` (`web` / `extension`).

| Event | When | Parameters |
|---|---|---|
| `game_start` | human's first move of a game | mode, difficulty, player_side, engine, theme, games_played, games_started (=1) |
| `game_end` | a real win | mode, difficulty, player_side, engine, theme, result, moves, player_moves, duration_sec, games_played; vs Computer also ai_avg_ms, difficulty_changed; wins, losses (1/0, vs Computer only) |
| `game_abandoned` | Restart / mode or side change / Play again mid-game, or leaving the page mid-game | same as game_end, but `how` instead of `result`, plus abandons (=1) |
| `theme_change` | 🎨 pressed | theme (the new one) |
| `log_share` | a share button on the "You win" panel | method, difficulty |

Parameter values:
- `mode`: `vs_computer` / `vs_human`. `difficulty`: `beginner` / `easy` / `medium` / `hard` / `expert` (= depth 1–5), `none` vs Human. `player_side`: `first` / `second`, `both` vs Human. `engine`: champion version, e.g. `v3` (`?engine=vN` overrides show up here), `none` vs Human. `theme`: `wood` / `neon` / `candy`.
- `result`: vs Computer `win` / `loss` (from the human's side); vs Human `p1_win` / `p2_win`. No draws in the UI.
- `how`: `new_game` / `page_closed` (sent with a beacon).
- `moves`: plies by both sides; `player_moves`: the human's moves (= moves vs Human). `duration_sec`: human's first move to end.
- `ai_avg_ms`: average computer think time per move on this device. Shows whether Expert is too slow on phones.
- `difficulty_changed`: `yes` if the difficulty at the end differs from the start (it stays changeable mid-game). `difficulty` is always the value at game_start.
- `method`: `share_file` (Web Share sheet) / `download` / `whatsapp_text`.
- `games_started` / `wins` / `losses` / `abandons`: per-event counts (1 or 0), summed per player for the Players table. wins/losses are 0 vs Human.
- `games_played`: games started in this browser so far (localStorage `cc-games`; stays on the device).

## Registered in GA (Chinese Checkers property → Admin → Custom definitions), 2026-12-12
Custom definitions only apply to data received **after** they are registered, so register any new parameter before publishing it.
- Event-scoped dimensions (GA name → parameter): Platform → `platform` (added later on 2026-12-12), Game Mode → `mode`, Difficulty → `difficulty`, Player Side → `player_side`, Engine → `engine`, Theme → `theme`, Game Result → `result`, Abandon How → `how`, Difficulty Changed → `difficulty_changed`, Share Method → `method`.
- Custom metrics: Game Moves → `moves` (standard), Player Moves → `player_moves` (standard), Games Played → `games_played` (standard; use Max, not Sum), Game Duration → `duration_sec` (seconds), AI Think Time → `ai_avg_ms` (milliseconds; use Average).
- Registered 2026-12-18: user-scoped dimension Player ID → `player_id`; standard metrics Games Started → `games_started`, Wins → `wins`, Losses → `losses`, Abandons → `abandons`.
- `game_name` is sent but not registered (the property only holds this game).

## Test locally
Open `http://localhost:8765/?analytics=debug`, play, and read `window.dataLayer` or the console. Verified 2026-12-12: start on human move (first and second side, vs Human), abandon on Restart and on pagehide (beacon), end on win, no report for a simulated win, theme_change, log_share.

## Dashboard
Data Studio report **"Chinese Checkers - Player Dashboard"** (nascentsoftware Google account, authuser=1): https://datastudio.google.com/reporting/d0da6743-6cf1-412d-b77d-5d7f1491d345 — a copy of the Tic Tac Revenge dashboard on data source "Chinese Checkers" (GA4 property 569267137), created 2026-12-18.
- **Overview**: active users, games started, time per player, game length, moves per game, users over time, country, events, new vs returning, games by player side.
- **Players**: table by Player ID (`player_id`) with Games Started, Wins, Losses, Abandons, duration, engagement; click a row to cross-filter the time series and Player Side table. Games before 2026-12-18 show Player ID "(not set)".
