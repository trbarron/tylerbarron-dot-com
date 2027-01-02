# Code Standards

Use these patterns for components, styling, and architecture across the site.

## Project Layout

A project's code lives in `app/features/<project>/`, with a thin route file:

- `components/`: React components
- `hooks/`: hooks (`use-….ts`)
- `lib/`: everything else that can run in a browser: rules, types, storage, JSON data
- `server/`: `….server.ts` files, such as Redis reads and writes

Imports within a project are relative (`../lib/types`); all others start with `~/`. `app/components/`, `app/hooks/` and `app/utils/` hold only what two or more projects, or the site itself, use. Contracts stay in `app/contracts/` and API routes in `app/routes/api/<project>/`.

## File Names

Every file and folder is kebab-case: `game-board.tsx` exports `GameBoard`, `use-polling.ts` exports `usePolling`, and a project's folder has the same name as its URL wherever it appears. `npm run lint` enforces it (`scripts/check-filenames.mjs`); the exceptions are listed there.

## Other Names

A project has one name everywhere, its URL slug: folders, tests, docs, the API folder, the contract `id`, the journey and the commit scope. `/marginal-maia-mentor` is never `maia` or `maia-drills`. Three features don't have their own top-level URL and keep a feature name and commit scope of their own: `pokemon-fight` (under `/pokemon-cup/fight`), `media-profile` (embedded in `/blog/media-format-appreciation-profile`), and `critical-d4` (embedded in `/blog/archimedean-d4`).

- **URLs**, pages and API alike, are kebab-case: `/api/blunder-watch/submit`. A URL that changes keeps its old address: a page or post redirects, and an API route answers at both (`LEGACY_API` in `app/routes.ts`), since an open tab still calls the old one.
- **JSON fields** are camelCase, in requests, responses and Redis values. Data that arrives from outside keeps the names it comes with (Cat Tracker, the pizza scrape).
- **Dates and timestamps**: calendar days use `YYYY-MM-DD` (`isoDate()` in `app/contracts/define.ts`). New timestamp fields in APIs and storage use integer milliseconds since the Unix epoch (`epochMs()`). Existing ISO-8601 fields and external payloads stay as they are.
- **Redis and localStorage keys** start with the project's name in camelCase: `blunderWatch:game:{date}`. Never rename a key or a field that holds data, so a few older ones differ (`maiaDrills:*`, `camelup:pending`, `pokemoncup:entries`, the counters in `collaborativeCheckmate:stats`). Their contracts are in `app/contracts/`.

## Component Standards

### File Structure

All component files must follow this structure:

```typescript
// 1. Imports (grouped)
import { useState } from 'react';
import type { ReactNode } from 'react';
import { useLoaderData } from 'react-router';
import { CustomComponent } from '~/components/custom-component';

// 2. TypeScript Interfaces
interface ComponentProps {
  title: string;
  children?: ReactNode;
  onClick?: () => void;
}

// 3. Component Definition
export default function ComponentName({ title, children, onClick }: ComponentProps) {
  // 3a. Hooks (state, then custom hooks; effects live inside custom hooks, see below)
  const [isActive, setIsActive] = useState(false);

  // 3b. Event Handlers
  const handleClick = () => {
    setIsActive(true);
    onClick?.();
  };

  // 3c. Render Logic
  return (
    <div className="container">
      <h1 className="text-2xl font-neo">{title}</h1>
      {children}
    </div>
  );
}
```

### Effects

A component never calls `useEffect` or `useLayoutEffect` itself: the `local/effects-in-hooks` lint rule (in `eslint.config.js`) allows them only inside a function named `use…`. An `eslint-disable` comment for it fails `npm run lint` too (`scripts/check-lint-disables.mjs`). Most effects aren't needed at all:

- A value computed from props or state: derive it while rendering.
- Work caused by a click or a submit: do it in the event handler.
- State to reset when something changes: give the component a `key`.
- An element to measure or set up: a ref callback (it can return a cleanup).
- Images to fetch ahead: `preload()` from `react-dom`, called while rendering.

The shared hooks cover the common cases: `useStoredValue` (localStorage), `useJson` (load a JSON file or endpoint in the browser), `usePolling`, `useNow` (a ticking clock), `useWindowEvent`, `useScrollLock`, and `usePageViews` / `useTrackNotFound` (analytics). A handler that needs the latest props inside an effect is a `useEffectEvent`, not a ref copied in an effect.

What's left keeps something outside React in sync, such as a chessground board or a request. Put it in a hook named for what it syncs (`useChessground`, `useDeck`), in the same file when only one component uses it, in the project’s `hooks/` directory when several project components use it, or in `app/hooks/` when multiple projects share it.

### API Requests

Call the site's own endpoints with `request<T>(url, options)` from `app/utils/request.ts`. It sends and reads JSON, and throws a `RequestError` with a `message` that can be shown as is (`errorMessage(err)`), the `status`, and the `body`. Pass `failed` for the message to use when the server gives no reason.

### Edit Secrets

There are no accounts. A feature that lets the maker of something change it later hands out a secret and stores only its digest: `newSecret()`, `digest()` and `secretMatches()` in `app/utils/secret.server.ts`.

### Export Conventions

- **Route files**: Use **default export** (required by React Router 7)
  ```typescript
  export default function RouteComponent() { ... }
  ```

- **Shared components**: Use **default export** for primary component, named exports for related types
  ```typescript
  export default function Button({ variant, children }: ButtonProps) { ... }
  export type { ButtonProps };
  ```

- **Utility functions**: Use **named exports**
  ```typescript
  export function formatDate(date: Date): string { ... }
  export function validateEmail(email: string): boolean { ... }
  ```

- **Custom hooks**: Use **named exports** with `use` prefix
  ```typescript
  export function useGameState(): UseGameStateReturn { ... }
  export function useStoredValue(key: string): string | null { ... }
  ```

### TypeScript Standards

**Required**:
- All component props must have explicit interfaces
- No `any` types (use `unknown` if truly dynamic)
- Enable strict mode (already configured)
- Use type imports when importing only types: `import type { Foo } from 'bar'`

**Example**:
```typescript
// ✅ GOOD
interface ButtonProps {
  variant: 'primary' | 'secondary' | 'danger';
  onClick?: () => void;
  disabled?: boolean;
  children: ReactNode;
}

export default function Button({ variant, onClick, disabled, children }: ButtonProps) {
  // Implementation
}

// ❌ BAD
export default function Button(props: any) { ... }
```

### File Size

- **Route files**: Target < 200 lines (routing + composition only)
- **Component files**: Target < 300 lines (single responsibility)
- **Hook files**: Target < 200 lines (focused logic)

Nothing enforces these, and some older files are well over. When a file grows past its target:
1. Extract feature components to separate files
2. Extract complex logic to custom hooks
3. Extract repeated JSX to sub-components
4. Move constants/types to dedicated files

## Styling Standards

### Tailwind CSS Only

**Required**: All styling must use Tailwind utility classes. Zero inline `style={}` objects.

```typescript
// ✅ GOOD
<div className="flex items-center justify-between p-4 bg-white border-4 border-black">
  <h2 className="text-xl font-bold font-neo">Title</h2>
</div>

// ❌ BAD
<div style={{ display: 'flex', padding: '1rem', background: 'white' }}>
  <h2 style={{ fontSize: '1.25rem', fontWeight: 'bold' }}>Title</h2>
</div>
```

### Theme-Based Fonts

**Required**: Use only theme-defined font utilities.

- **Body text**: `font-neo` (Inter) or no class (defaults to theme)
- **Code blocks**: `font-mono` (IBM Plex Mono)
- **No hardcoded fonts**: Never use `font-family` in styles

```typescript
// ✅ GOOD
<p className="text-base font-neo">Body text</p>
<code className="font-mono">const x = 42;</code>

// ❌ BAD
<p style={{ fontFamily: 'Inter' }}>Body text</p>
<p className="font-mono">Body text</p>  {/* Wrong context */}
```

### Responsive Design

Use Tailwind's responsive modifiers consistently:

```typescript
<div className="
  grid grid-cols-1           // Mobile: single column
  md:grid-cols-2             // Tablet: 2 columns
  lg:grid-cols-3             // Desktop: 3 columns
  gap-4 p-4
">
```

### Color Palette

The UI layer is strictly monochrome (see `DESIGN.md`, enforced by `npm run check:design`):

```typescript
// Surface & contrast tokens
className="bg-white text-black"           // Default surface
className="bg-black text-white"           // Inverted / active / header bar
className="bg-neutral-100 text-black"     // Recessed surface (#F5F5F5)
className="border-black border-4"         // Primary container border
className="border-black border-2"         // Interior / secondary border
```

If a game display or data visualization genuinely requires color, annotate the deliberate exception with a `design-allow: color — <why>` comment (or `design-allow-file: color — <why>`).

The site is light-only (no `dark:` theme).

## Component Patterns

### Shared Components

Extract UI patterns used in **2+ routes** as shared components in `app/components/`.

**Approved Shared Components**:

1. **Lightbox** - Full-screen monochrome image viewer (`app/components/lightbox.tsx`) with keyboard navigation, scroll lock, optional captions, and thumbnail strip. It is the site's only image viewer. A page of photos doesn't use it directly: `<ArticlePhoto photos={photos} index={0} />` shows one and opens the viewer on it
2. **Dialog** - Every modal: native `<dialog>` with Escape, backdrop close and a focus trap; `open` / `onClose` / `title` (see `DESIGN.md`)
3. **Button** - Standardized buttons: `primary` / `secondary` / `danger` in `sm` / `md` / `lg` (see `DESIGN.md`); `buttonClass()` for button-styled links
4. **TextField / Checkbox** - Labelled form fields (`app/components/field.tsx`); the input's look comes from the global input rules, so don't style inputs directly
5. **Panel** - Titled boxes: a 4px border with a light or `dark` title bar, optional `subtitle` / `aside` / `padded` (see `DESIGN.md`)
6. **Notice** - Error and info messages: `tone`, optional `title` and `action`; monochrome, with errors marked by a 4px border (see `DESIGN.md`)
7. **GoalsSheet** (`GoalsReview`, `GoalsBoard`, `GoalsYearNav`) - Dense two-column annual goals review and forward-looking goals board for MDX posts
8. **Board** - The chessboard, lazy-loaded with its placeholder (`app/components/board.tsx`). Don't import `chessboard.tsx` directly
9. **Spinner / Loading** - The only loading animation (see `DESIGN.md`)
10. **Leaderboard / DailyLeaderboard** - Ranked players, and a day's standings fetched and refreshed
11. **UsernameField / UsernameDialog** - With `useUsername()`, one username for every game
12. **Segmented / RatingField / CopyButton** - A row of options, Maia's rating slider, and a copy button with feedback
13. **Stat** - A labelled number in a box (`app/components/stat.tsx`)
14. **Page** - Navbar, content and footer (`app/components/page.tsx`). Every page but the homepage uses it; `className` lays out the content
15. **Article classes** - `.article` / `.article-card` / `.article-header` / `.subarticle` classes in `app/styles/index.css` (replaces the old `ArticleLayout` / `Article` / `Subarticle` wrapper components)

**Usage Pattern**:
```typescript
// app/routes/my-route.tsx
import ArticlePhoto from '~/components/article-photo';

const photos = [{ src: getImageUrl('my-route/one.jpg'), alt: 'Photo 1', caption: 'The first one' }];

export default function MyRoute() {
  return <ArticlePhoto photos={photos} index={0} />;
}
```

### Custom Hooks

Keep project hooks in `app/features/<project>/hooks/` and shared hooks in `app/hooks/`. When a poll can restart, pass its signal to fetch and check `signal.aborted` before updating state.

**Naming**: `use` prefix, descriptive name, camelCase, in a kebab-case file (`useGameState` in `use-game-state.ts`)

**Example**:
```typescript
// app/hooks/use-game-state.ts
export function useGameState(initialBoard: ChessBoard) {
  const [board, setBoard] = useState(initialBoard);
  const [moves, setMoves] = useState<Move[]>([]);

  const makeMove = (move: Move) => {
    // Move logic
  };

  return { board, moves, makeMove };
}

// Usage in route
import { useGameState } from '~/hooks/useGameState';

export default function ChessRoute() {
  const { board, moves, makeMove } = useGameState(initialBoard);
  // ...
}
```

### Route File Pattern

Route files should be minimal - handle routing concerns only:

```typescript
// app/routes/my-route.tsx
import type { Route } from './+types/my-route';
import FeatureComponent from '~/components/FeatureComponent';

// Loader for data fetching
export async function loader({ request }: Route.LoaderArgs) {
  const data = await fetchData();
  return { data };
}

// Action for form submissions
export async function action({ request }: Route.ActionArgs) {
  const formData = await request.formData();
  // Handle submission
  return redirect('/success');
}

// Component for rendering
export default function MyRoute() {
  const { data } = useLoaderData<typeof loader>();

  return <FeatureComponent data={data} />;
}
```

**Route responsibilities**:
- Data loading (`loader`)
- Form handling (`action`)
- Meta tags (`meta` export)
- Error boundaries (`ErrorBoundary` export)
- **NOT**: Complex UI logic, large JSX trees

## State Management

### Local State

Use `useState` for component-local state:

```typescript
const [isOpen, setIsOpen] = useState(false);
const [count, setCount] = useState(0);
```

### Shared State (Props Drilling)

Pass state through props for simple parent-child communication:

```typescript
function Parent() {
  const [user, setUser] = useState<User | null>(null);
  return <Child user={user} onUserChange={setUser} />;
}
```

### Persistent State

Read localStorage with `useStoredValue` instead of copying it into state in an effect. It returns `null` on the server, then the stored string. Write with `writeStorage` or `writeJson` (`app/utils/browser-storage.ts`), which re-render readers and return `false` when storage is blocked or full; lint rejects `localStorage` elsewhere:

```typescript
import { useStoredValue } from '~/hooks/use-stored-value';
import { writeStorage } from '~/utils/browser-storage';

function Component() {
  const username = useStoredValue('app:username');
  const save = (name: string) => writeStorage('app:username', name);
}
```

**Do NOT use**:
- Context API (not needed for current scope)
- Redux/Zustand (unnecessary complexity)
- Global variables (breaks React paradigms)

## ESLint & Design Guardrails

### Enforced Rules (`eslint.config.js` + `scripts/check-design.mjs`)

- **No inline styles:** `react/forbid-dom-props` forbids `style` props (use Tailwind utility classes)
- **Explicit button types:** `react/button-has-type` requires `type="button"` / `"submit"` / `"reset"` on `<button>` elements
- **Internal navigation:** `no-restricted-syntax` flags `<a href="/...">` (without `download` or `target="_blank"`) in favor of React Router `<Link to="...">`
- **API calls:** `no-restricted-syntax` flags `fetch('/api/…')` in favor of `request` (`app/utils/request.ts`)
- **TypeScript strictness:** `@typescript-eslint/no-explicit-any`, `@typescript-eslint/no-unused-vars` (leading `_` ignored), `@typescript-eslint/consistent-type-imports` (`import type`), and type-checked `@typescript-eslint/no-floating-promises` in `app/` and `server.ts`
- **React Hooks:** `react-hooks/rules-of-hooks` (`error`), `react-hooks/exhaustive-deps` (`warn`), React Compiler rules, and `local/effects-in-hooks`
- **No debug logs:** `no-console` (`error`, allowing `warn` and `error`; relaxed in `scripts/` and `tests/`)
- **Import hygiene:** `import/no-unresolved` (with `virtual:` ignored for `virtual:posts-index`) and `import/no-cycle`
- **Disable hygiene:** `reportUnusedDisableDirectives: 'error'` flags stale `eslint-disable` comments, and `scripts/check-lint-disables.mjs` rejects disabling locked rules
- **Design system rules (`npm run check:design`):** fails on rounded corners (`rounded-*` except `rounded-full`), box shadows, `italic`, Tailwind color hues, `font-sans`, and `animate-spin` / `animate-pulse` in `app/` unless explicitly exempted with `design-allow:`

### Checks

CI runs these on every PR and push, and main won't deploy unless they pass. Run them before pushing:
```bash
npm run lint          # ESLint
npm run typecheck     # TypeScript
npm run format        # Prettier, fixes in place (CI runs npm run format:check)
npm run check:design  # DESIGN.md class guard
npm run check:og      # OG cards + MDX image refs
```

Prettier's settings live under `prettier` in `package.json` (single quotes, 120 columns, Tailwind class order). Markdown and MDX are excluded in `.prettierignore`, since reformatting prose can change how it reads. Formatting-only commits go in `.git-blame-ignore-revs`.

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

There is no DOM in Vitest, so a hook can't be tested there. Move its decisions into a pure module the hook applies, and test that: `useMultipleChoiceChessGame` fetches, waits and draws, while `features/multiple-choice-chess/lib/session.ts` decides.

A property or model test needs mutations that show it can fail (`tests/mutations/`).

### Screenshots in PRs

For a PR that changes how a page looks, run `npm run pr-screenshots`: it captures production against the branch and posts the comment itself. See `CLAUDE.md` for the flags.

## Documentation Standards

### Component Documentation

Add JSDoc comments for complex components:

```typescript
/** A captioned photo in a project write-up that opens the lightbox. */
export default function ArticlePhoto({ photo, index, onOpen, layout = 'start' }: ArticlePhotoProps) { ... }
```

## Anti-Patterns to Avoid

### ❌ Inline Styles
```typescript
// BAD
<div style={{ margin: '20px', color: 'red' }}>
```

### ❌ Hardcoded Fonts
```typescript
// BAD
<p style={{ fontFamily: 'Inter' }}>Text</p>
<p className="font-mono">Body text</p>  // Wrong context
```

### ❌ Large Route Files
```typescript
// BAD - 800+ lines in route file
export default function MyRoute() {
  // Tons of JSX and logic
}
```

### ❌ Prop Drilling Hell
```typescript
// BAD - passing props through 5+ levels
<A prop={x}><B prop={x}><C prop={x}>...</C></B></A>
// Better: Use custom hook or extract component
```

### ❌ Any Types
```typescript
// BAD
function process(data: any) { ... }

// GOOD
function process(data: unknown) {
  if (typeof data === 'string') { ... }
}
```

## Shared Primitives

- `app/components/button.tsx`, `dialog.tsx`, `lightbox.tsx`, `article-photo.tsx`, `field.tsx`, `panel.tsx`, `notice.tsx`, `goals-sheet.tsx`, `board.tsx`, `spinner.tsx`, `leaderboard.tsx`, `username-field.tsx`, `segmented.tsx`, `rating-field.tsx`, `copy-button.tsx`
- `.article` / `.subarticle` and `.prose` rules in `app/styles/index.css`
