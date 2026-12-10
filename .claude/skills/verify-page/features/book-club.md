# Book Club

A host creates a vote on a list of books and shares an invite link; each voter joins by name, spends a fixed number of upvotes and downvotes, and locks in; the host closes voting and everyone sees the scores. The host is recognised by a private token carried once in the host link's URL fragment and then kept in that browser; a voter by a random token kept in theirs. Journeys: `scripts/journeys/book-club.mjs`.

## Sub-features

- **Create vote** form (Vote name, Books, Upvotes, Downvotes, Allow multiple votes per book). `vote`.
- **Host page**: **Invite voters** (invite link, private host link), **Voters** list with "n/m locked in", **Close voting & reveal results**. `vote`.
- **Host session**: the host link's token saved and removed from the address bar; a reload keeps the host; a browser without it is asked for the link. `vote`.
- **Ballot**: **Join vote**, up/down buttons with votes left, **Lock in my votes**, **Locked in** after a reload. `vote` (multiple votes per book not covered).
- **Results** for host and voters after closing; the 5-second refresh. `vote`.
- Copy buttons: not covered.

## How to get to it (user POV)

`/book-club` (also `/snazzy-book-club-voting-tool`). Creating a vote opens its host page; voters use the invite link, `/book-club/<id>`.

## Driving it with npm run verify

Preconditions: baseline (`features/README.md`); `redis-server` installed. Run `npm run verify -- --journey book-club`.

`vote` (the voter and a third person each get their own browser via `newPage`):

- **Create**: Vote name "Verify book club", three books, **Create vote** → `/book-club/<id>/host` with no `#host=` left in the URL, the vote's title, "No voters yet.", and `bookClub:host:<id>` in localStorage.
- **Reload the host page** → still the host page, the invite link is `<origin>/book-club/<id>`.
- **Voter** opens the invite link, **Your name** "Ann", **Join the vote** → "Ann’s ballot", "2 upvotes left · 1 downvote left".
- **Voter** upvotes two books, downvotes the third, **Lock in my votes** → **Lock in votes** → "Locked in".
- **Voter reloads** → still "Locked in", "Results available when voting closes."
- **Host** → "1/1 locked in" and Ann listed (within two refreshes).
- **Host** → **Close voting & reveal results** → **Close voting** → "Voting closed" and results: +1, +1, −1 with their up/down counts.
- **Voter** → **Results** shown.
- **Another browser** opens the host page without the link → "Open the private host link you saved when creating this vote."

## Gotchas

- Pages refresh every 5 seconds, so changes made in another browser take up to a refresh to appear; the journey allows 12 s.
- The host token is read from the URL fragment once per page load and then removed with `history.replaceState`; a test that needs the link again must take it from the **Private host link** field.
- Each person needs their own browser profile: the voter token lives in localStorage, so two voters in one browser are the same voter.
