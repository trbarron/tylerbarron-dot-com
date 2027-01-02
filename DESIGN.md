# Design System: Barron Wasteland

## Visual Theme & Atmosphere

Use a utilitarian, neo-brutalist style. Set uppercase type against white fields with heavy black borders and square corners. Keep surfaces flat and shadow-free.

Keep related information close together. Use borders to distinguish groups.

## Color Palette & Roles

**Absolute Black** (`#000000`) — Primary text, all borders, button fill on hover, table headers. The non-negotiable anchor of the system.

**Pure White** (`#FFFFFF`) — Primary background, button resting state, card surfaces. Maximum contrast partner to Absolute Black.

**Obsidian Accent** (`#171717`) — Text selections, active states, social icon hover fills, prose link hover backgrounds. Softer than pure black but still reads as dark.

**Ash Gray** (`#F5F5F5`) — Loading placeholders, blockquote fill, code block surfaces, focused input background. A breath of space without leaving the monochrome world.

**Concrete Gray** (`#E5E5E5`) — Disabled button and input backgrounds. Communicates inactivity without color.

**Graphite** (`#404040`) — Disabled button text. Legible but clearly muted.

> **Color rule:** The entire UI is monochrome. Never introduce a new hue into the UI layer.

---

## Typography Rules

**Neo Font — Inter** (`font-neo`): `"Inter", system-ui, -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif`
- Body weight: 500 (medium) — purposeful, not thin
- Heading weight: 700–800 (bold/extrabold) — heavy, imposing
- Button/label weight: 700, uppercase, letter-spacing `0.05em`
- Base size: 16px, line-height 1.3 (tight)
- Headings use `letter-spacing: -0.02em` (tighter tracking)
- All headings are uppercase — no exceptions

**Mono Font — IBM Plex Mono** (`font-mono`): `"IBM Plex Mono", "SF Mono", "Monaco", "Consolas", "Liberation Mono", "Courier New", monospace`
- Weight: 400 — code is data, not emphasis
- Used for: inline code, code blocks, any data that benefits from fixed-width
- Never use for UI labels or prose

**Type scale (prose context):**
- `h1`: 3xl–5xl, weight 800, uppercase, tracked tight, 4px bottom border
- `h2`: 2xl–28px (`lg:text-[1.75rem]`), weight 800, uppercase
- `h3`: lg–xl, weight 700, uppercase
- `h4`: base–lg, weight 700, uppercase
- Body: 17–18px, weight 500, line-height 1.6
- Blockquote: 16–17px, weight 500, line-height 1.5

---

## Component Stylings

### Buttons

Use `<Button>` (`app/components/button.tsx`); for a link that should look like a button, `buttonClass()` from the same file. Don't hand-roll button classes.

All buttons: sharp corners, Inter 700, uppercase, `letter-spacing: 0.05em`, colors invert in `0.1s`. Hover inverts on devices that can hover; the same inversion shows **while pressed** on every device, touch included (the site's `hover:` variant covers both). Background and text always change together, so a pressed or hovered button keeps its contrast.

| Variant | Resting | Hover / pressed | Use for |
|---|---|---|---|
| `primary` | White text on black | Black text on white | The one main action on a screen (Find my errors, Create new game, Next card) |
| `secondary` (default) | Black text on white | White text on black | Everything else |
| `danger` | Same as secondary, **one step heavier border** | Same as secondary | Irreversible actions: resign, claim a win, delete. Weight, not color, marks it |

| Size | Border (danger) | Padding | Text | Use for |
|---|---|---|---|---|
| `sm` | 2px (4px) | `px-3`, at least 44px tall | 14px | Inline actions beside other content (Copy, Show answer, history arrows) |
| `md` (default) | 4px (8px) | `px-6 py-3` | 16px | Standalone buttons, dialog actions |
| `lg` | 4px (8px) | `px-6 py-4` | 18px | A screen's single call to action, usually full width |

- **Disabled:** `#E5E5E5` background, `#404040` text, `#D4D4D4` border; no hover or press change.
- **Tap targets:** nothing under 44px tall.
- **Copying:** `<CopyButton text={link}>Copy link</CopyButton>` reads "Copied" for two seconds, or "Copy failed".
- **Not buttons, so not `<Button>`:** controls that happen to be clickable but have their own shape. They follow the same rules (black/white, sharp, invert on hover/press, 44px tap target).
  - Game pieces and list rows: Multiple Choice Chess's move tiles and history chips, a lobby's open-game rows, lightbox thumbnails.
  - `<Segmented>` (`app/components/segmented.tsx`): two or three options in a row, the selected one filled black. `kind="tabs"` when it switches what's below (Chesser Guesser's Endless/Ranked), otherwise a setting.
  - A game's own input, with states a form button doesn't have: Blunder Watch's flag button (feedback flashes, timer bar).

### Dialogs

Every modal is `<Dialog>` (`app/components/dialog.tsx`), on the native `<dialog>`.

- **Shape:** a white box with a 4px black border, `max-w-sm` (a yes/no question) or `max-w-md`, over a `black/70` backdrop. No shadow, no blur, no radius.
- **Header:** the title in uppercase extrabold over a 4px rule, with an optional grey subtitle line. The title is the dialog's accessible name.
- **Actions:** at the bottom, in a two-column grid when there are two. Cancel or the safe choice goes first, so it gets focus when the dialog opens.
- **Closing:** Escape and a click on the backdrop call `onClose`. No ✕ in the corner: a dialog closes from its own buttons, Escape, or the backdrop.
- **Focus:** opening moves focus to the first focusable element and keeps Tab inside the dialog; the page behind can't be clicked.
- The photo lightbox (`app/components/lightbox.tsx`) has its own look, a `black/85` backdrop and a Close button. It shares the closing and focus rules through `modal.tsx`, which `<Dialog>` is built on too.

### Inputs, Selects, Textareas
- Border: 2px solid black
- Padding: `px-3 py-2`
- Font: Inter 500, 16px
- Resting: white background, black text
- Focus: `#F5F5F5` background, black border preserved, no ring/outline
- Range sliders: black track, 24px square thumb (no border-radius), white inner border
- Checkboxes: 20px square, black fill on checked with white checkmark `✓`
- Radios: 20px circle, black fill on checked with white dot center
- File inputs: the "Choose File" control is a small black uppercase button
- **Where it lives:** these looks are the global `input` / `select` / `textarea` rules in `app/styles/index.css`. Don't put border, ring, radius or background classes on an input: a utility beats the global rule, which is how fields drifted to accent rings and rounded grey borders.
- **Labelled fields are `<TextField>` and `<Checkbox>`** (`app/components/field.tsx`). A label is uppercase bold `text-xs` above the input, with an optional `hint` line under it; a checkbox's label sits to its right, and the whole row is clickable.

### Notices

Messages about state, such as a failed load, a rejected submission or an inactive opponent, are `<Notice>` (`app/components/notice.tsx`).

- **`error`** (default): white, 4px black border, `role="alert"`. Severity is shown by border weight, like a `danger` button, never by red.
- **`info`**: Ash Gray (`#F5F5F5`), 2px black border, `role="status"`.
- Black `text-sm` body, with an optional bold uppercase `title` line and an `action` on the right (Retry, Claim win).
- Status that belongs to a game's own display stays there, colored as the game needs: Maia's arrow legend, Collaborative Checkmate's ready dots and log rows, Blunder Watch's red miss flash.

### Cards & Containers
- Border: 4px solid black, no border-radius
- Interactive cards: subtle background shift or lift on hover (`transition: 0.1s ease`)
- Inner content padding: typically `p-4` or `p-6`
- **A titled box is `<Panel>`** (`app/components/panel.tsx`). The title bar comes in two kinds:
  - **Light** (default): the title over a 2px rule. For page sections: Maia's Build a deck, the lobbies' Open Games, Move History, Blunder Replay.
  - **Dark** (`dark`): white on a black bar over a 4px rule. For game sidebars and leaderboards: Chesser Guesser's Progress, a leaderboard, Maia's drill card.
  - Either way the title is uppercase extrabold `text-sm`, left-aligned, with an optional `subtitle` line under it and an `aside` (a legend, a count) on the right.
  - Content is unpadded so tables and lists can run edge to edge; `padded` adds `p-6`.

### Tables
- Outer border: 4px solid black
- Inner borders (th, td): 2px solid black
- `th`: black background, white text, uppercase, `font-weight: 700`, `letter-spacing: 0.05em`
- `td`: white background, black text, `font-weight: 500`
- Full width by default

### Navigation (Navbar)
- Solid white background (`bg-white`); scrolls with the page
- Bottom border: 4px solid black
- Branding: "BARRON WASTELAND" in `font-neo` extrabold, `tracking-tighter`
- Nav links: standard hover inversion (white-on-black)

### Footer
- Top border: 4px solid black
- Centered layout
- Social buttons: 48×48px square, 2px solid black border, 24px icons centered, inverts to black on hover

### Loading
- **`<Loading>`** (`app/components/spinner.tsx`) is the wheel beside a few words: "Loading map…". Give it the space the content will fill (`aspect-square`, `p-8`), so nothing jumps.
- **`<Spinner>`** is the wheel alone, for a status line or a title bar. `size-6`, or `size-4` in small text.
- The wheel is the *Interesting Nonsense* "thinking" overlay: five of eight cut-corner tiles, stepping an eighth of a turn on each 16th note at 110 BPM. It takes the text color, and holds still for people who ask for less motion.
- Use a progress bar instead when the size is known, such as a model download.
- `npm run check:design` rejects `animate-spin` and `animate-pulse`.

### Leaderboards
- **`<Leaderboard>`** (`app/components/leaderboard.tsx`): a dark panel of rank, username and score, with an optional one-line `note` on how scores work. This browser's player is inverted and marked "(you)", and added at the bottom when they're below the top rows.
- Names appear as typed, since `Bob` and `bob` can be different players. Ranks are numbers, not medals.
- A daily game uses `<DailyLeaderboard>`, which also fetches the day's standings and refreshes them every minute.
- Standings with several columns (Camel Up Cup, Vampire Survivors) are tables.

### Open games
- **`<OpenGames>`** (`app/components/open-games.tsx`): a lobby's joinable games, each row one button with the code, an optional detail (seats taken), its age ("45s ago", `timeAgo`) and **Join**. `useOpenGames` fetches them every 5 seconds; the list stays up meanwhile.

### Usernames
- One name for every game, 1–20 letters, numbers or underscores (`app/utils/username.ts`). Read it with `useUsername()` and store it with `saveUsername()`.
- **`<UsernameField>`** is the input; **`<UsernameDialog>`** asks for a name partway through a game.

### Links (in Prose)
- Default: `font-weight: 600`, black text, no underline
- Underline replacement: 3px solid black `border-bottom`, `padding-bottom: 2px`
- Hover: background shifts to Obsidian (`#171717`), text becomes white, border-color matches background

### Blockquotes
- Left border: 4px on phones, 8px on `sm+` (`border-l-4 sm:border-l-8`), solid black
- Background: `#F5F5F5`
- Font: 16–17px, weight 500, line-height 1.5
- No quotation mark pseudo-elements

### Inline Code
- Background: `#F0F0F0`, `px-1.5 py-0.5`, slight rounding (`rounded-sm`)
- Font: IBM Plex Mono, 0.85em, weight 400

### Code Blocks (`pre`)
- Background: `#F5F5F5`
- Left border: 4px solid black
- Font: IBM Plex Mono, 0.9em, line-height 1.6
- Horizontally scrollable

---

## Layout Principles

**Container max-width:** Essays use `49rem` (`--spacing-xl`) — a deliberately narrow reading width that forces intentional whitespace on wide screens. Games and tools go wider.

**Base unit:** 4px (standard Tailwind scale).

**Spacing philosophy:** Generous vertical rhythm within content; tight horizontal containment. Sections are separated by borders, not by whitespace alone.

**Grid:** Prose flows single-column. Side-by-side layouts (game UIs, dashboards, card lists) use Tailwind grid or flex.

**Navigation:** Top of the page, full-width, 4px bottom border.

**Page structure:**
1. Navbar
2. Hero / page header (full-width, heavy typography)
3. Content area (centered; `49rem` for essays)
4. Footer (full-width, 4px top border)

---

## Depth & Elevation

This system has **no box shadows**. Elevation is communicated entirely through:

- **Border weight**: 4px = primary UI surface, 2px = secondary/interior, 8px = emphasis accent (blockquote)
- **Background contrast**: `#FFFFFF` (surface) vs `#F5F5F5` (recessed) vs `#000000` (elevated/inverted)

No drop shadows. No blurs on content.

One exception: the homepage's project cards lift on hover with a **hard** shadow, `6px 6px 0 #111`, offset and unblurred. It reads as the card rising off the page rather than as softness.

---

## Do's and Don'ts

`npm run check:design` (a CI job) enforces the class-level rules below: it fails on rounded corners, shadows, italics, hues and `font-sans` in `app/`. A deliberate exception, such as a game display that needs color, carries a `design-allow: <rule> — <why>` comment (that line) or `design-allow-file: <rule> — <why>` (the whole file).

**Do:**
- Use 4px borders for all primary UI containers and `md`/`lg` buttons (2px for `sm`)
- Use uppercase for all headings, buttons, and table headers
- Keep the palette strictly monochrome in the UI layer
- Use Inter at 700–800 weight for anything that needs to command attention
- Invert colors (white-on-black) for all hover/active states, background and text together
- Mark destructive actions with a heavier border (`danger`), never with color
- Use `<Loading>` or `<Spinner>` for loading states
- Use IBM Plex Mono exclusively for code and data

**Don't:**
- Add border-radius to any UI element — the design language is sharp
- Introduce color into the UI layer (gradients, colored text, colored borders)
- Use font weights below 500 for body text — thin text breaks the utilitarian feel
- Add box shadows — depth comes from borders and surface contrast
- Use `transition` durations longer than `0.2s` — feedback should feel instant
- Use italic text — the system is declarative, not conversational
- Soften or round anything — if it feels too harsh, that's correct

---

## Responsive Behavior

**Breakpoints** (Tailwind defaults):
- `sm`: 640px — not heavily used; single-column holds well
- `md`: 768px — nav may collapse
- `lg`: 1024px — typography scales up (prose body 17→18px, headings grow 1 step)
- `xl`: 1280px+ — the essay container (`49rem`) stays fixed; outer margins grow

**Touch targets:** At least 44px tall. Social footer buttons are 48px.

**Typography scaling:** Headings scale between mobile (`text-4xl`) and desktop (`text-6xl`) using responsive Tailwind prefixes. Body text scales from 17px to 18px at `lg`.

**Layout collapsing:** Single-column on phones. No hidden nav hamburger menus specified — if added, follow the inversion pattern (white icon on black drawer).

---

## Agent Prompt Guide

Use these phrases when prompting AI agents to generate UI for this design system:

**Color references:**
- "Absolute Black (`#000000`) border"
- "Pure White (`#FFFFFF`) background"
- "Obsidian Accent (`#171717`) hover state"
- "Ash Gray (`#F5F5F5`) surface"

**Tone cues:**
- "Neo-brutalist, sharp edges, no border-radius"
- "Monochrome UI with heavy 4px borders"
- "Uppercase, bold Inter headings"
- "Inverts to white-on-black on hover"

**Ready-to-use component prompts:**
- *Button:* "A button with 4px solid black border, white background, black uppercase text in Inter 700, that inverts to black background white text on hover, transition 0.1s ease, no border-radius."
- *Card:* "A card container with 4px solid black border, white background, no border-radius, and sharp corners."
- *Input:* "A text input with 2px solid black border, white background, that shifts to `#F5F5F5` on focus with no outline ring."
- *Table:* "A table with 4px outer border, 2px inner borders, black header cells with white uppercase text, white body cells."

**Iteration strategy:** When refining generated output, reference the specific hex token and border weight. E.g., "Change the border to 4px solid `#000000`" rather than "make the border thicker."
