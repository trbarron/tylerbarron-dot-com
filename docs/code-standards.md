# Code Standards: Website Modernization

**Feature**: 001-modernize-website | **Version**: 1.0.0 | **Date**: 2025-12-30

Use these patterns for components, styling, and architecture across the site.

## Target Architecture

**Reference Implementation**: The ChesserGuesser component suite represents the approved modern pattern. All refactored code should follow similar conventions.

## Component Standards

### File Structure

All component files must follow this structure:

```typescript
// 1. Imports (grouped)
import { useState } from 'react';
import type { ReactNode } from 'react';
import { useLoaderData } from 'react-router';
import { CustomComponent } from '~/components/CustomComponent';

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

The shared hooks cover the common cases: `useStoredValue` (localStorage), `usePolling`, `useNow` (a ticking clock), `useWindowEvent`, `useScrollLock`, and `usePageViews` / `useTrackNotFound` (analytics). A handler that needs the latest props inside an effect is a `useEffectEvent`, not a ref copied in an effect.

What's left keeps something outside React in sync, such as a chessground board or a request. Put it in a hook named for what it syncs (`useChessground`, `useDeck`), in the same file when only one component uses it, in the project’s `hooks/` directory when several project components use it, or in `app/hooks/` when multiple projects share it.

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
  export function useLocalStorage<T>(key: string, initial: T): [T, Setter<T>] { ... }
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

### File Size Limits

- **Route files**: Target < 200 lines (routing + composition only)
- **Component files**: Target < 300 lines (single responsibility)
- **Hook files**: Target < 200 lines (focused logic)
- **Maximum**: 500 lines (constitutional limit, ESLint warning)

**Decomposition Strategy**:
If a file exceeds limits:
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

1. **Lightbox** - Full-screen monochrome image viewer (`app/components/Lightbox.tsx`) with keyboard navigation, scroll lock, optional captions, and thumbnail strip
2. **Dialog** - Every modal: native `<dialog>` with Escape, backdrop close and a focus trap; `open` / `onClose` / `title` (see `DESIGN.md`)
3. **Button** - Standardized buttons: `primary` / `secondary` / `danger` in `sm` / `md` / `lg` (see `DESIGN.md`); `buttonClass()` for button-styled links
4. **TextField / Checkbox** - Labelled form fields (`app/components/Field.tsx`); the input's look comes from the global input rules, so don't style inputs directly
5. **Panel** - Titled boxes: a 4px border with a light or `dark` title bar, optional `subtitle` / `aside` / `padded` (see `DESIGN.md`)
6. **Notice** - Error and info messages: `tone`, optional `title` and `action`; monochrome, with errors marked by a 4px border (see `DESIGN.md`)
7. **GoalsSheet** (`GoalsReview`, `GoalsBoard`, `GoalsYearNav`) - Dense two-column annual goals review and forward-looking goals board for MDX posts
8. **Page layout primitives** - `.article` / `.article-card` / `.article-header` / `.subarticle` classes in `app/styles/index.css` (replaces the old `ArticleLayout` / `Article` / `Subarticle` wrapper components)

**Usage Pattern**:
```typescript
// app/routes/myRoute.tsx
import Lightbox from '~/components/Lightbox';

export default function MyRoute() {
  const slides = [{ src: '/image1.jpg', alt: 'Photo 1' }];
  return <Lightbox open={open} close={() => setOpen(false)} slides={slides} />;
}
```

### Custom Hooks

Keep project hooks in `app/features/<project>/hooks/` and shared hooks in `app/hooks/`. When a poll can restart, pass its signal to fetch and check `signal.aborted` before updating state.

**Naming**: `use` prefix, descriptive name, camelCase

**Example**:
```typescript
// app/hooks/useGameState.ts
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
// app/routes/myRoute.tsx
import type { Route } from './+types/myRoute';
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

Use `useLocalStorage` hook for client-side persistence:

```typescript
import { useLocalStorage } from '~/hooks/useLocalStorage';

function Component() {
  const [settings, setSettings] = useLocalStorage('app-settings', defaultSettings);
  // Automatically syncs with localStorage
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
- **TypeScript strictness:** `@typescript-eslint/no-explicit-any`, `@typescript-eslint/no-unused-vars` (leading `_` ignored), `@typescript-eslint/consistent-type-imports` (`import type`), and type-checked `@typescript-eslint/no-floating-promises` in `app/` and `server.ts`
- **React Hooks:** `react-hooks/rules-of-hooks` (`error`), `react-hooks/exhaustive-deps` (`warn`), React Compiler rules, and `local/effects-in-hooks`
- **No debug logs:** `no-console` (`error`, allowing `warn` and `error`; relaxed in `scripts/` and `tests/`)
- **Import hygiene:** `import/no-unresolved` (with `virtual:` ignored for `virtual:posts-index`) and `import/no-cycle`
- **Disable hygiene:** `reportUnusedDisableDirectives: 'error'` flags stale `eslint-disable` comments, and `scripts/check-lint-disables.mjs` rejects disabling locked rules
- **Design system rules (`npm run check:design`):** fails on rounded corners (`rounded-*` except `rounded-full`), box shadows, `italic`, Tailwind color hues, and `font-sans` in `app/` unless explicitly exempted with `design-allow:`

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

### Component Tests

Test extracted components independently:

```typescript
// tests/components/Button.spec.ts
import { render, screen, fireEvent } from '@testing-library/react';
import Button from '~/components/Button';

test('Button renders with correct variant', () => {
  render(<Button variant="primary">Click me</Button>);
  const button = screen.getByRole('button');
  expect(button).toHaveClass('bg-black', 'text-white'); // Primary variant
});

test('Button calls onClick handler', () => {
  const handleClick = vi.fn();
  render(<Button variant="primary" onClick={handleClick}>Click</Button>);
  fireEvent.click(screen.getByRole('button'));
  expect(handleClick).toHaveBeenCalledOnce();
});
```

### Visual Regression Tests

Use Playwright for screenshot-based testing:

```typescript
// tests/visual/routes.spec.ts
import { test, expect } from '@playwright/test';

test('theRiddler route matches baseline', async ({ page }) => {
  await page.goto('/theRiddler');
  await expect(page).toHaveScreenshot('theRiddler.png', {
    maxDiffPixels: 100  // Allow minor rendering differences
  });
});
```

### Screenshots in PRs

Regression baselines (above) are not PR screenshots. For a PR that changes how a page looks, run `npm run pr-screenshots`: it captures production against the branch and posts the comment itself. See `CLAUDE.md` for the flags.

### Existing Tests

**Requirement**: All existing tests must continue to pass after refactoring.

```bash
npm test  # Must pass with 100% of existing tests
```

## Documentation Standards

### Component Documentation

Add JSDoc comments for complex components:

```typescript
/**
 * PhotoGallery displays a grid or masonry layout of images
 * with optional lightbox functionality.
 *
 * @example
 * ```tsx
 * <PhotoGallery
 *   images={['/img1.jpg', '/img2.jpg']}
 *   layout="grid"
 *   lightbox
 * />
 * ```
 */
interface PhotoGalleryProps { ... }
export default function PhotoGallery({ ... }: PhotoGalleryProps) { ... }
```

### README Updates

Update component README if creating new shared component directory:

```markdown
# Components

## PhotoGallery

Image gallery component with grid/masonry layouts and lightbox support.

**Props**: See `PhotoGallery.tsx` for full interface.

**Usage**: Import from `~/components/PhotoGallery`
```

## Migration Checklist

Use this checklist when refactoring a route:

- [ ] Read entire route file to understand functionality
- [ ] Identify inline styles → map to Tailwind classes
- [ ] Identify hardcoded fonts → replace with theme utilities
- [ ] Extract repeated JSX → create shared components
- [ ] Extract complex logic → create custom hooks
- [ ] Update imports to use new components/hooks
- [ ] Verify TypeScript interfaces for all props
- [ ] Run `npm run lint` and `npm run typecheck`
- [ ] Run visual regression test for route
- [ ] Verify existing functionality works (manual testing)
- [ ] Verify existing tests pass (`npm test`)
- [ ] Update route to use Tailwind-only styling
- [ ] Commit with descriptive message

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

## Reference Implementations

### ✅ ChesserGuesser Suite

**Files**:
- `app/routes/chesserGuesser.tsx` - Route file (needs decomposition)
- `app/components/ChesserGuesser/ModeSwitcher.tsx` - Clean component
- `app/components/ChesserGuesser/UsernameModal.tsx` - Modal pattern
- `app/components/ChesserGuesser/DailyProgressTracker.tsx` - Complex component
- `app/components/ChesserGuesser/Leaderboard.tsx` - Data display

**Why it's good**:
- Modern Tailwind 4 patterns
- Proper TypeScript interfaces
- Component decomposition
- Clean separation of concerns
- Theme-based styling

### ✅ Shared Monochrome Primitives

- `app/components/Button.tsx`, `Dialog.tsx`, `Field.tsx`, `Panel.tsx`, `Notice.tsx`, `GoalsSheet.tsx`
- `.article` / `.subarticle` and `.prose` rules in `app/styles/index.css`

## Version History

| Version | Date | Changes |
|---------|------|---------|
| 1.0.0 | 2025-12-30 | Initial code standards for modernization feature |

## Enforcement

These standards are enforced through:
1. **ESLint**: Automated linting catches violations
2. **TypeScript**: Type checking prevents unsafe code
3. **Code Review**: Human verification of patterns
4. **Visual Regression**: Screenshot tests catch layout breaks
5. **Pre-Commit Hooks**: Blocks commits that violate standards

## Questions?

Refer to:
- This document for approved patterns
- ChesserGuesser suite for reference implementations
