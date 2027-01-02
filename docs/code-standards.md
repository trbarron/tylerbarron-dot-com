# Code Standards

Architectural patterns and conventions for components, hooks, state, and tests. For mechanically enforced lint and design rules, see the table in `AGENT.md`.

## Project Layout

A project's code lives in `app/features/<project>/`, with a thin route file:

- `components/`: React components
- `hooks/`: hooks (`use-….ts`)
- `lib/`: browser-safe rules, types, storage, JSON data
- `server/`: `….server.ts` files (Redis, DynamoDB, server helpers)

Imports within a project are relative (`../lib/types`); all others start with `~/`. `app/components/`, `app/hooks/` and `app/utils/` hold only what two or more projects, or the site itself, use. Contracts stay in `app/contracts/` and API routes in `app/routes/api/<project>/`.

## Other Names

A project has one name everywhere, its URL slug: folders, tests, docs, the API folder, the contract `id`, the journey and the commit scope. `/marginal-maia-mentor` is never `maia` or `maia-drills`. Three features don't have their own top-level URL and keep a feature name and commit scope of their own: `pokemon-fight` (under `/pokemon-cup/fight`), `media-profile` (embedded in `/blog/media-format-appreciation-profile`), and `critical-d4` (embedded in `/blog/archimedean-d4`).

- **URLs**, pages and API alike, are kebab-case: `/api/blunder-watch/submit`. A URL that changes keeps its old address: a page or post redirects, and an API route answers at both (`LEGACY_API` in `app/routes.ts`), since an open tab still calls the old one.
- **JSON fields** are camelCase, in requests, responses and Redis values. Data that arrives from outside keeps the names it comes with (Cat Tracker, the pizza scrape).
- **Dates and timestamps**: calendar days use `YYYY-MM-DD` (`isoDate()` in `app/contracts/define.ts`). New timestamp fields in APIs and storage use integer milliseconds since the Unix epoch (`epochMs()`). Existing ISO-8601 fields and external payloads stay as they are.
- **Redis and localStorage keys** start with the project's name in camelCase: `blunderWatch:game:{date}`. Never rename a key or a field that holds data, so a few older ones differ (`maiaDrills:*`, `camelup:pending`, `pokemoncup:entries`, the counters in `collaborativeCheckmate:stats`). Their contracts are in `app/contracts/`.

## Component Standards

### Effects

`local/effects-in-hooks` restricts `useEffect` and `useLayoutEffect` to functions named `use…`. Before writing a hook, check whether an effect is needed at all:

- A value computed from props or state: derive it while rendering.
- Work caused by a click or a submit: do it in the event handler.
- State to reset when something changes: give the component a `key`.
- An element to measure or set up: a ref callback (it can return a cleanup).
- Images to fetch ahead: `preload()` from `react-dom`, called while rendering.

The shared hooks cover common cases: `useStoredValue` (localStorage), `useJson` (load a JSON file or endpoint in the browser), `usePolling`, `useNow` (a ticking clock), `useWindowEvent`, `useScrollLock`, and `usePageViews` / `useTrackNotFound` (analytics). A handler that needs the latest props inside an effect is a `useEffectEvent`, not a ref copied in an effect.

What's left keeps something outside React in sync (a chessground board, a subscription, a request). Name the hook for what it syncs (`useChessground`, `useDeck`) — in the same file for one component, `features/<project>/hooks/` within a project, or `app/hooks/` when shared.

### API Requests

Call the site's own endpoints with `request<T>(url, options)` from `app/utils/request.ts`. It sends and reads JSON, and throws a `RequestError` with a user-facing `message` (`errorMessage(err)`), `status`, and `body`. Pass `failed` for the fallback message when the server gives no reason.

### Edit Secrets

There are no accounts. A feature that lets the maker of something change it later hands out a secret and stores only its digest: `newSecret()`, `digest()` and `secretMatches()` in `app/utils/secret.server.ts`.

### Export Conventions

- **Route files**: default export (`loader`, `action`, `meta`, `ErrorBoundary` as named exports)
- **Shared components**: default export for the primary component, named exports for related types
- **Utilities and custom hooks**: named exports (`formatDate`, `useGameState`)

### File Size

Targets (unenforced; older files may exceed them):

- **Route files**: < 200 lines (routing, loaders, actions, meta, composition only)
- **Component files**: < 300 lines
- **Hook files**: < 200 lines

## Styling & Design Exceptions

The UI is strictly monochrome and light-only (`DESIGN.md`, enforced by `npm run check:design`). Use Tailwind responsive prefixes (`grid-cols-1 md:grid-cols-2 lg:grid-cols-3`) and monochrome tokens (`bg-white`, `bg-black`, `bg-neutral-100`, `border-black`).

When a game display or data visualization genuinely requires color (or another exception), annotate it with `design-allow: <rule> — <why>` on that line or the line above, or `design-allow-file: <rule> — <why>` for the whole file.

## Component Patterns

### Shared Components

Extract UI patterns used in **2+ routes** into `app/components/`:

1. **Page** (`app/components/page.tsx`) — Navbar, content and footer; every page except the homepage uses it
2. **Panel** (`app/components/panel.tsx`) — Titled boxes: 4px border, light or `dark` title bar, optional `subtitle` / `aside` / `padded`
3. **Button** (`app/components/button.tsx`) — `primary` / `secondary` / `danger` in `sm` / `md` / `lg`; `buttonClass()` for button-styled links
4. **Dialog** (`app/components/dialog.tsx`) — Every modal (built on `modal.tsx` native `<dialog>` with Escape, backdrop close, and focus trap)
5. **Notice** (`app/components/notice.tsx`) — Monochrome error (`4px` border) and info messages with optional `title` and `action`
6. **TextField / Checkbox** (`app/components/field.tsx`) — Labelled form fields (input styles live globally in `app/styles/index.css`)
7. **Spinner / Loading** (`app/components/spinner.tsx`) — The only loading animation
8. **Lightbox / ArticlePhoto** (`app/components/lightbox.tsx`, `article-photo.tsx`) — Full-screen monochrome image viewer; photo pages use `<ArticlePhoto photos={photos} index={0} />`
9. **Board** (`app/components/board.tsx`) — Lazy-loaded chessboard with reserved space
10. **Leaderboard / DailyLeaderboard** (`app/components/leaderboard.tsx`, `daily-leaderboard.tsx`) — Ranked players and auto-refreshing daily standings
11. **UsernameField / UsernameDialog** (`app/components/username-field.tsx`, `username-dialog.tsx`) — Paired with `useUsername()` for one browser-wide username
12. **Segmented / RatingField / CopyButton / Stat** — Option tabs, Maia rating slider, copy button with feedback, and labelled stat box
13. **GoalsSheet** (`app/components/goals-sheet.tsx`) — Dense two-column annual goals review and board for MDX posts
14. **Article classes** (`.article`, `.article-card`, `.article-header`, `.subarticle`, `.prose`) in `app/styles/index.css`

### Custom Hooks

Keep project hooks in `app/features/<project>/hooks/` and shared hooks in `app/hooks/`. When a poll can restart, pass its `AbortSignal` to fetch and check `signal.aborted` before updating state.

```typescript
// app/hooks/use-game-state.ts -> import { useGameState } from '~/hooks/use-game-state';
export function useGameState(initialBoard: ChessBoard) {
  const [board, setBoard] = useState(initialBoard);
  return { board, setBoard };
}
```

### Route File Pattern

Keep route files focused on `loader`, `action`, `meta`, `ErrorBoundary`, and rendering a feature component:

```typescript
// app/routes/my-route.tsx
import { useLoaderData } from 'react-router';
import type { Route } from './+types/my-route';
import FeatureComponent from '~/features/my-route/components/feature-component';

export async function loader({ request }: Route.LoaderArgs) {
  return { data: await fetchData(request) };
}

export default function MyRoute() {
  const { data } = useLoaderData<typeof loader>();
  return <FeatureComponent data={data} />;
}
```

## State Management

- **Local state**: `useState`
- **Shared state**: props drilling for shallow trees; extract a custom hook or component instead of deep prop drilling. Do not add Context, Redux, or Zustand for current scope.
- **Persistent state**: read with `useStoredValue`, write with `writeStorage` or `writeJson` (`app/utils/browser-storage.ts`), which notify readers and return `false` when storage is blocked or full.

## Testing Standards

Pick the lightest check that can fail for the bug you're worried about:

| What you changed | Check it with |
| --- | --- |
| A rule, a calculation, a parser | A Vitest test of a pure module (`tests/unit/`) |
| State that changes through many steps | A model test over random steps (`tests/unit/*-model.test.ts`) |
| An API route | A route test (`tests/api/`); its responses are checked against the contract |
| Something two requests can race on | A real-Redis test (`tests/integration/`, `npm run test:redis`) |
| What a component renders | `renderToStaticMarkup` in Vitest (`tests/components/`) |
| Anything with clicks, timers or two players | A journey (`scripts/journeys/`) |
| Any page | `npm run verify -- --route /<path>` |

There is no DOM in Vitest, so move a hook's decisions into a pure module and test that (`useMultipleChoiceChessGame` fetches and waits, while `features/multiple-choice-chess/lib/session.ts` decides). A property or model test needs mutations that show it can fail (`tests/mutations/`).

For visual PRs, run `npm run pr-screenshots` (see `docs/pr-screenshots.md` for flags). Prettier formatting lives in `package.json`; Markdown and MDX are excluded in `.prettierignore`.

## Component Documentation

Add brief JSDoc comments on shared components explaining their contract:

```typescript
/** A captioned photo in a project write-up that opens the lightbox. */
export default function ArticlePhoto({ photos, index, layout = 'start' }: ArticlePhotoProps) { ... }
```
