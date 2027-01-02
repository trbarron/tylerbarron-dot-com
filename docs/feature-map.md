# Feature map

Every page a visitor can open, described from their side: what the page is for, the named parts of the page (use these names when talking about it), and what it needs to show real content. Check any page with `npm run verify -- --route <path>`, or all of them with `--route all` (see `.claude/skills/verify-page/SKILL.md`). Features with runnable user journeys are listed in `.claude/skills/verify-page/features/README.md`.

`tests/unit/feature-map.test.ts` fails when a page route in `app/routes.ts` has no section here. Add the section in the same PR as the route. It also fails when a feature with journeys doesn't give their command here.

**Data** says where a page's content comes from. "Redis" pages need `--env-file <path>` with a `REDIS_URL`. Without it they render their empty or error state, which is worth checking too.

## /

Homepage. **Projects** shows curated cards (`FEATURED_URLS` in `app/utils/projects.ts`). **Recent writing** shows the five newest public posts, including project write-ups. **All projects** and **All writing** open the full indexes. Data: static project and post indexes.

## /pokemon-cup

Pokémon Cup 2k27, a tournament for bots. Interactive poster (with the rules version from `app/features/pokemon-cup/lib/rules.ts`, linking **The pool** to the mon pool and **Rules** to the full rules), links to the guide, rules, pool and code, a **Fight a bot** card, an expandable **Enter a bot** card (**Bot name**, **Your name**, **Bot file (.py, max 512 KB)**, **Squad (Showdown export)**, **Replacement code**) and the **Entries** table (**Bot**, **By**, **Sent**). A new entry shows its replacement code once. After February 14, 2027 the form is replaced by **Entries closed**. Data: names and dates from Redis (`pokemoncup:entries`); the form posts to `/api/pokemon-cup/submit`, which emails an alert through SES.

## /pokemon-cup/fight

Linked from `/pokemon-cup` (**Fight a bot**). A person plays one battle against a house bot, all in the browser. **Opponent** (**Easy**, **Medium**, **Hard**), **Your squad** (four starter squads, or **Custom**: any six species), **Start**, then **Pick four**, **Battle**, the battle screen (tabs **Moves**, **Switch** and **Info**), **Skip**, **Leave**, **Battle log**, **Rematch** and **Change squad**. Journeys: `npm run verify -- --journey pokemon-fight`. Data: none. The engine is `app/features/pokemon-fight/lib/cup-engine.client.js`, built from the [pokemon-cup-2k27](https://github.com/trbarron/pokemon-cup-2k27) repository with `node scripts/build-browser.js <file>`; build it again when the cup's rules, sets or bots change.

## /projects

Project directory. **Tools & games** includes the chess collection. **Experiments** links to the Rascals and Vampire Survivors dashboards. **Archive** collects earlier projects. Data: static project index.

A project launches with a post and stays listed here afterwards (see "Launch a project" in the README). For a dashboard that only makes sense inside its article, link to it in the post and set `category: 'article'` and `article: '/blog/<slug>'` on the dashboard entry in `app/utils/projects.ts`. Remove it from `FEATURED_URLS` if featured. Its route and sitemap entry stay intact.

## /chess

Chess tools grouped by **Play**, **Practice** and **Evaluate**. Data: static project index.

## /blog/:slug

A blog post from `posts/<slug>.mdx`. Article body, **More posts** prev/next nav, comments (giscus). Data: static MDX. Example: `/blog/fastball-mph-difference`.

## /writing

Index of every blog post. Data: static post index.

## /book-club

Shadow launch: not linked from the homepage, nav or sitemap. Create a vote for the next book. Journeys: `npm run verify -- --journey book-club`. `/snazzy-book-club-voting-tool` redirects here. Data: Redis.

## /book-club/:pollId

A voter's ballot for one poll. Data: Redis; needs a poll created from `/book-club`.

## /book-club/:pollId/host

The host's view of a poll: **Voters** and results. Data: Redis; needs a poll and its host link.

## /blunder-watch

Daily chess game played back move by move; press when you spot a blunder. Journeys: `npm run verify -- --journey blunder-watch`. Parts: player ratings and **Blunders** count, status bar (**Ready** / move count), board, **Start game** button, **Daily Leaderboard** panel (**Today's Leaderboard**), **About Blunder Watch**. Data: Redis (daily game, leaderboard); polls the leaderboard every minute.

## /bouldering-tracker

Project write-up: computer vision for climbing style. Data: static.

## /camel-up-cup

Camel Up bot tournament. Journeys: `npm run verify -- --journey camel-up-cup`. Live leaderboard (**Elo**, **Win %**, **Coins**, **Games**, **Max ms**), pending submissions shown at the bottom of the standings (**pending calculation**), **Head to head** (how often one bot finishes ahead of another; hidden when the board has no data for it), bot upload form (**Your name**, **Bot name**, **Bot file (.py, max 64 KB)**). `/camel-up-cup/leaderboard` redirects here. Data: tournament results JSON on the CDN and pending submission metadata from Redis (`camelup:pending`); upload goes to `/api/camel-up-cup/submit`.

## /camel-up-cup/2018

Archived results of the 2018 tournament. Data: static.

## /cat-tracker

**Cat Work Tracker**: time the cat spends in the office. Summary numbers, details panel (histogram) behind a toggle, **Error loading data** state. Data: external API (AWS API Gateway), fetched by the loader and the details toggle.

## /cat-tracker/blog

Write-up of how the cat tracker was built. Data: static.

## /chesser-guesser

Guess the engine eval of a position. Journeys: `npm run verify -- --journey chesser-guesser`. Board, eval guess control, **Daily Leaderboard**, **About Chesser Guesser**, a notice with example positions if the puzzles fail to load. Data: Redis (puzzles, leaderboard); polls the leaderboard every minute.

## /collaborative-checkmate

Lobby: **Username** (remembered, and shared with the other games), **Game Code**, **Players** (2 vs Maia, with **Maia rating**, or 2 vs 2), **Private game**, create or join, **Open Games**. Journeys: `npm run verify -- --journey collaborative-checkmate`. Data: Redis; lists open games by polling.

## /collaborative-checkmate/:gameId/:playerId

Two against two, or two against Maia: seats, ready up, each teammate submits and locks in a move; the engine settles disagreements. Board, status and timer, seats, game log, **Start or join another**. Data: Redis; create a game from the lobby to get a URL. Rules: `docs/collaborative-checkmate.md`.

## /generative-art

Gallery of plotter and generative artwork. Data: static images.

## /marginal-maia-mentor

Flashcards from moves a slightly stronger player would choose. Journeys: `npm run verify -- --journey marginal-maia-mentor`. **Build a deck** form (Lichess username, sources), **Favorite decks**, drill view with board and engine feedback. Runs Maia and Stockfish in the browser. `/maia-drills` redirects here. Data: Lichess API, browser engines, progress in `localStorage`, decks via `/api/marginal-maia-mentor/*`. Docs: `docs/marginal-maia-mentor.md`.

## /opening-blitz

Unlisted: not on `/chess` or in the sitemap, and `noindex`. Opening-repertoire drill: timed or untimed study. Journeys: `npm run verify -- --journey opening-blitz`. **Add a repertoire** (Import PGN file/paste with color toggle, Lichess Study URL, **Starters** with short and full 2027 PGNs for both colors), **Repertoires** list (select, rename, replace PGN, delete), **Drill** settings (**Timed** / **Study** mode, Board / Type notation input, opening filter; Timed: **Opponent** with **Lichess blitz** (default) or **Adaptive** and Elo, fixed 5 s clock, Full Line; Study: **Start at move** with the count of starting positions, **Start study**, **Due today** with **Review due** and **Add previously practised positions**), **Study** (untimed line from the chosen move: a non-book move says try again, **Show move**, PGN comments, **Review line** with Previous/Next/**First miss**, **Retry position**, **Next line**) and **Due review** (up to 10 due positions, one move each, a first-try miss comes back after three others, **Continue line**), **Leaderboard** (all-players total, top totals, **Change username**, **Sync practice**, **Pause sync**, **Download combined log** for the same name across devices via DynamoDB), the drill (board or typed SAN **Move** box, shot clock, score and streak multiplier, strikes, the opening's ECO code and name, feedback) and the run summary with missed positions and **Practice misses**, and **Progress** (from Drill settings or the summary: practised positions, accuracy and time per opening graded Weak/Shaky/Strong/New, **Scheduled recall** (first answers when due, by days since the last one and input), **Weakest positions** with **Practice these**). Repertoires, per-position stats, review cards (due dates per position, `reviewCards`) and a log of every run and answer stay in the browser in IndexedDB (`opening-blitz-db`), settings, best scores and the username in `localStorage` (`openingBlitz:*`); finished runs post their points to Redis (`openingBlitz:*`, via `/api/opening-blitz/*`) for the leaderboard; Maia loads for gaps in the counts or adaptive Elo weighting. Data: Lichess blitz statistics by [MyChessLab](https://mychesslab.uk/open-data), CC BY 4.0, extracted by `scripts/generate-opening-frequencies.py` into one file per band. Lichess study API for study imports; opening names from `app/features/opening-blitz/lib/opening-names.json` (generated from Lichess's CC0 chess-openings by `scripts/generate-opening-names.mjs`), loaded as its own chunk. Docs: `docs/opening-blitz.md`.

## /beyond-the-book

Unlisted, like `/opening-blitz`. Five moves against Maia where opening preparation ends, graded afterwards by Stockfish. Journeys: `npm run verify -- --journey beyond-the-book`. **Position** (**Transition · Scotch Gambit** after 9.Qxc5, **Declined · Budapest 3.d5**, and **Transition · <repertoire>** for each repertoire saved in Opening Blitz, from the end of a random line), **Maia's first move** (Scotch only: **Always Nge7** / **Maia chooses**), **Maia rating**, **Plan (optional)**, **Start**, and **Recent games** (last 50: scenario, result, acceptable moves). The game: board, "Move n of 5", **Resign**, the plan, the moves, "Maia is thinking…" with the model download, and **Try again** if Maia fails. **Review**: result, the scenario's question, **Acceptable moves** (within 5 win-chance points of Stockfish's best), start and end evaluation, **Largest loss** with the better move, Maia's gifts, a per-move list, the board with the played (red) and best (green) arrows, **Previous** / **Next** / **Largest loss**, **Retry position** (Maia's earlier replies repeat while the position matches), **Play another defense**, **Export PGN**, **New game**. Games stay in `localStorage` (`beyondTheBook:games`); repertoires are read from Opening Blitz's IndexedDB (`opening-blitz-db`). Maia-3 (~44 MB) and Stockfish load when a game starts. With Opening Blitz sync enabled, saved games also upload to the shared practice log. Docs: `docs/opening-training/beyond-the-book.md`.

## /pizza-rating

National pizza ratings. Journeys: `npm run verify -- --journey pizza-rating`. Map scored by Pizza Score percentile, "Check your town" search by place or ZIP. Data: `public/images/pizza-rating/*.json` from the CDN (same origin).

## /runescape-rascals

Live view of four AI agents playing together. Journeys: `npm run verify -- --journey runescape-rascals`. Panels: **Agent stats**, **Skills**, **Banks**, **Routines**, **Message board**, **Decision log**, **Agent changes**, **Total level over time**; **The party is offline** state. Data: Redis snapshot; polls.

## /vampire-survivors

Vampire Survivors Bot Lab: **High scores** table (bots and humans), **Bot run** video. Journeys: `npm run verify -- --journey vampire-survivors`. Data: Redis leaderboard.

## /vampire-survivors/rl

Results of the finished PPO training: highest mean survival, **Mean survival time** chart with a **Checkpoint** slider, **Versions** table, **Log**. Data: `app/features/vampire-survivors/lib/training.json`, frozen when training ended on December 9, 2026.

## /the-riddler

FiveThirtyEight Riddler puzzle write-ups, **Submitted Problems**. Data: static.

## /set

Computer vision for the Set card game; demo video. Also served at `/Set`. Data: static.

## /ssbm

Super Smash Bros. Melee hardware and software mods, custom GameCube controllers. Data: static.

## /multiple-choice-chess

Lobby: create a game or join one of the **Open Games**. Journeys: `npm run verify -- --journey multiple-choice-chess`. Data: Redis; polls open games.

## /multiple-choice-chess/:gameId

Pick the best move from four engine-generated options against an opponent. Board, four move choices, **Share this link:** invite, engine status, **Opponent inactive** and **Resign this game?** dialogs. Someone who isn't playing gets **Join Game** while the second seat is open, then a read-only board. Data: Redis, Stockfish in the browser; create a game from the lobby to get a URL. Docs: `docs/multiple-choice-chess.md`.

## /multiple-choice-chess/:gameId/:playerId

Old game links. Saves the player id in the browser and goes to `/multiple-choice-chess/:gameId`.
