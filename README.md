# Portfolio Royale

Six fixed $100,000 portfolios, entered at the January 2, 2026 close.

## Local development

Use Node.js 22 or newer.

```sh
npm ci
npm run dev
npm test
npm run build
```

The app starts from `public/data/market-history.json`. No Yahoo request or API key is needed to load the chart. Live quotes remain optional through the existing Finnhub integration.

Select a player in the leaderboard to highlight their historical performance and show their holdings. The chart supports pointer, touch, and keyboard inspection; 1M and 3M show the latest 21 and 63 trading sessions while returns remain measured from the competition start. The interface uses locally hosted Geist and Instrument Serif fonts and adapts the holdings table for phones.

## Daily history

```sh
npm run history:update
```

The downloader uses [yahoo-finance2](https://github.com/gadicc/yahoo-finance2) on the server/command line, never in the browser. It fetches the 42 unique symbols once each, serially with pacing and bounded retries, then saves the full dataset atomically. It excludes today's bar until 18:00 America/New_York. It validates the common trading calendar, currency, symbol, and positive prices for every holding. A failed symbol, missing trading date, or regressing end date rejects the entire refresh and preserves the saved snapshot.

The complete window is fetched again on updates because Yahoo's historical Close series is split-adjusted. Appending new-basis prices to an old-basis cache after a split would corrupt returns. There are only about 10,000 prices for the current competition. Existing history remains available during upstream outages. Yahoo is unofficial and may rate-limit or change its endpoints; the library's code license does not license redistribution of the underlying data.

`Refresh daily portfolio history` runs on weekdays at 23:37 UTC and supports manual dispatch. The workflow becomes scheduled when present on `main`. It commits only a complete, tested data snapshot. No paid market-data API or new secret is required. Branch protection must allow this bot's data commits; otherwise use a reviewed data PR or another permitted storage path. GitHub may delay scheduled runs and disable schedules on inactive public repositories after 60 days; check the Actions page if updates stop. Data freshness is visible in the app.

Production loads the bundled snapshot immediately and also checks the public snapshot on GitHub's `main` branch. This permits daily data updates even when a bot commit does not trigger a Vercel deployment. A failed/older remote response cannot replace newer cached data. Before this feature reaches `main`, previews use their bundled snapshot. `VITE_HISTORY_URL` can override the remote JSON URL; local development uses only the bundled snapshot unless this variable is set.

## Calculation rules

- Original allocations and uninvested cash are preserved; there is no daily rebalancing.
- `value(t) = cash + sum(allocation * close(t) / close(start))`.
- `return(t) = value(t) / 100000 - 1`.
- Close uses Yahoo's split-adjusted, dividend-unadjusted values. Do not use `adjclose` or apply split events to the ratio again.
- The verified start close is used for both historical charts and the daily/live leaderboard. Original hardcoded entries are retained in `src/data/portfolios.js` and the dataset for audit. Some were different from January 2's verified closes (notably NVO); using verified prices corrects the previous scores.
- All portfolios start at exactly $100,000 and 0%. Cash dividends, reinvestment, fees, taxes, and deposits/withdrawals are outside these competition rules.
- Live mode is explicitly separate from historical closes. Missing or old live quotes use the saved close and the UI reports the fallback count. The daily chart never appends an intraday quote.
- `GOLD` means **Gold.com, Inc.**, confirmed by the user. Preserve that identity.

Tests cover split handling, dividend exclusion, allocation weights/cash, New York daylight-saving cutoffs, incomplete-data rejection, and the saved dataset's coverage and starting values.

## Deployment

This remains the existing Vite app on Vercel. Use `npm run build`, output directory `dist`, and Node.js 22+. No new backend or paid service is needed. Merge the feature branch to publish through the existing Git integration and enable the daily workflow. Keep Yahoo's data-use terms in mind before expanding beyond the current personal portfolio competition.

## 2026 archive

Keep [the 2026 permalink](https://portfolio-royale.vercel.app/2026) mapped to the original USD competition when adding later seasons. The root and permalink currently show the same season. The Vercel rewrite preserves the URL, so a future season selector can use the pathname. Keep the 2026 data file separate from any new competition.

Live mode ends at the December 31 regular close (16:00 New York). Until the complete close arrives, the last verified day remains visible as pending. The updater caps its query at December 31 and checks for all 251 [NYSE sessions](https://www.nyse.com/publicdocs/Trading_Days.pdf). If the provider is late the next scheduled run retries. After the final file is saved, future runs validate it and exit before contacting Yahoo. Never roll this file forward into another season.

## 2027 season

[2027 player login](https://portfolio-royale.vercel.app/2027) uses the same Vite project with a Vercel function in Frankfurt. The root changes seasons at midnight Berlin time on January 1. Share only the private group invite with players. The fragment supplies the signup code. Existing users can sign in by name and password. Save passwords in a password manager. Registration and account removal end at the draft lock.

- The server stores private salted password hashes, lists, changes, the single recorded draft and market snapshot in a private Vercel Blob store. The league file uses conditional writes and each player has a revision number. Competing saves retry against the latest league version. An identical retry of the latest edit is safe. The roster exposes readiness only. Before lock, the scheduled job checks registrations and saved lists against the ticker directory without returning them. A missing league file or version stops writes to protect the existing game. A successful response confirms persistence. No credentials or lists belong in Git, logs or static assets.
- Vercel production needs BLOB_READ_WRITE_TOKEN, GROUP_INVITE, LEAGUE_KEY and MARKET_KEY. The GitHub Actions secret MARKET_KEY matches the production scheduler credential. Redeploy after rotating any key. Changing LEAGUE_KEY invalidates sessions. Never expose the store token or job key to browsers.
- The [Nasdaq directory](https://www.nasdaqtrader.com/dynamic/SymDir/nasdaqtraded.txt) supplies the search list. Every scheduled job checks for changes. Reject incomplete or implausibly shrunken feeds. Inactive listings are hidden from search and excluded from new claims. Existing rankings stay editable and count toward qualification, with inactive choices skipped in the draw. The workflow loads split-adjusted USD closes without dividends from Yahoo, starting December 31, 2026. Incomplete benchmarks or regressing dates reject a refresh. Never combine prices from different split bases. An isolated missing close, acquisition or delisting holds the last verified value for up to five consecutive trading sessions. At the fifth missing mark, the slot becomes cash until a reshuffle. Without a verified entry close, the full stake is returned. There are no separate merger payouts or replacement shares. The conversion is recorded per slot. Missing year-end quotes settle on the first successful sync from January 6, 2028 UTC. Broad outages (at least three missing tickers and over half of active symbols) pause cash conversions.
- The server locks entries on January 2 at 13:00 Europe/Berlin. An authenticated read or scheduled job after lock records the random five-round snake once. No admin start button. At 17:00 the synchronized broadcast starts with a reverse lottery. Each turn takes eight seconds. Four five-second round breaks and seven awards bring the 20-player show to 14 minutes 40 seconds. Live timing and the claim cutoff use the same server schedule. Click Enable draft sound in the lobby or Sound off on the board to enable the locally generated effects. Fullscreen is optional. Standings offers a separate replay with a timeline and speed controls. A list of 10–15 different tickers qualifies. If the list runs out, the player can claim an available pick for each open slot after the shared reveal and before January 3 at 18:00 Berlin. First confirmation wins. Each claim is final until the next window. Any unfilled slots stay in cash until April. The original replay is immutable. Claims are stored separately and use the same December 31 entry prices. A January 3 job refreshes quotes after the window closes. One ticker per person, one owner per ticker and direction league-wide. The $20,000 short slots have fixed entry exposure and zero is permanent at a close, including after a price correction.
- Private swap requests open on the first Friday of April, July and October at 13:00 Berlin time. They lock at 13:00 Berlin on April 9, July 9 and October 8. The April 3, July 3 and October 2 editions remind players. On April 10, July 10 and October 9 the newspaper and copied recap show completed moves with directions and Friday values. Pending or unsuccessful requests stay private. Prior session standings determine reverse priority, then snake by pass. Accepted swaps execute at that day's close. A zero balance stays zero. Daily marks are recomputed from full history with the same price basis. Market data never changes the recorded draw.
- The unranked $100,000 SPY comparison follows the same closing-price rule as player positions. It does not claim SPY. The Saturday edition has a copy button and uses weekly dollar performance, SPY and QQQ, and recent [MarketWatch](https://feeds.content.dowjones.io/public/rss/mw_topstories) headlines when available. It appears in the app at 08:00 Berlin. There is no outbound messaging.
- Run npm test and npm run build. Use node scripts/league-update.mjs --dry-run to check the feeds without secrets. The Portfolio Royale 2027 action also supports manual dispatch. The first job of each month commits only a year-month receipt. Player data is held in private storage independently of Git. Local Vite alone serves the front end only.


### Broadcast rehearsal

Open [the 20-player demo](https://portfolio-royale.vercel.app/2027?demo=20) to watch the fictional draft. The demo mounts only the broadcast component. It does not sign in, access the league service or save data. Run `node scripts/draft-demo.mjs` to recreate the fixture from its fixed fictional entries. At 4× it runs for 3 minutes 40 seconds. Use 1× to rehearse live timing.

Only demand counts for drafted sides, anonymous first-choice losses and award results are shared with players. Award ties are shared. Active rivalries compare each side’s return since its own entry. The Saturday edition features the current pair with the widest spread. Selected [company marks](https://github.com/logoapi/logo-api) are bundled locally under `public/marks` with source and licensing notes. Other symbols use letter tiles. The browser never sends player picks to a third-party logo service.

### Operating the league

- Sign-ins last through the 2027 season. Existing active sessions upgrade when players next open the league. A cleared cookie still requires sign-in.
- The owner is bound to the existing player's internal ID in private state. Verify identity privately before using **Admin · Password resets** below the player area. Give the player the one-time code privately. They open **Forgot password?** and enter a new password. Codes expire in 30 minutes and a replacement invalidates the previous code. A completed reset revokes the player's old sessions without changing their rankings. The admin cannot remove their own account or issue themselves a reset code.
- The scheduled workflow runs every day, including weekends. Its first job of each Berlin date snapshots the private league state in `2027/backups/daily/YYYY-MM-DD.json`. Every first draft and quarterly settlement saves the exact source revision under `2027/backups/before-draft/` or `2027/backups/before-YYYY-MM-DD/` before committing. A storage failure stops the transition and the next request retries. Snapshots contain password hashes and private entries. Keep them in private storage. They share the Blob store with live data and do not cover loss of the entire store. The ticker feed is rebuilt separately.
- Restore only after reviewing the intended snapshot and intervening edits. Pause writes, retain the current state privately, and verify players, ownership, draft and trades on an isolated copy. Discard outstanding recovery codes and invalidate superseded sessions. Prefer a post-draw copy once the draw has run since an earlier snapshot has no recorded draft. Use an identity-encoded private read and a conditional write with the current strong ETag. Stop on conflict. Verify the roster, holdings and sync before reopening.
