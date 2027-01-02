# Tyler Barron's personal website

Source for the projects, chess tools, maps, and MDX blog at [tylerbarron.com](https://tylerbarron.com).

## Run the site locally

Use Node.js 24 or later and npm. From the repository root, run:

```sh
npm ci
npm run dev
```

In [Paseo](https://paseo.sh), `paseo.json` installs the packages in each new worktree and adds three scripts: `dev` (on a port of its own), `check` (lint, types, formatting and unit tests) and `verify` (every page in a browser). Run `verify` in one worktree at a time, since it always uses port 5199.

Pages and API handlers live in `app/routes/`. For a project with its own UI, hooks and data access, follow `app/features/opening-blitz/`. Other projects still use the older layout under `app/components/`, `app/hooks/` and `app/utils/`. Keep shared code in those directories. The site uses React Router 7, React 19, TypeScript, and Vite 8. Chessground renders chessboards, and D3 draws maps and charts.

## Check a change

| Task | Command |
| --- | --- |
| Check types | `npm run typecheck` |
| Lint | `npm run lint` |
| Check formatting | `npm run format:check` |
| Apply formatting | `npm run format` |
| Run unit tests | `npm test` |
| Run them all, with a throwaway Redis | `npm run test:redis` |
| Rerun tests as files change | `npm run test:watch` |
| Open a page in a browser and check it | `npm run verify -- --route /<path>` |
| Open every page and post | `npm run verify -- --route all` |
| Follow every link and image on the live site | `npm run check:links` |
| Check live APIs and files against their contracts | `npm run check:live` |
| Click through a feature | `npm run verify -- --journey <feature>` |
| Break the modeled code and require the tests to notice | `npm run test:mutations:fast` |

`npm test` skips the tests that need Redis; CI runs them. Anything that starts its own Redis uses `redis-server`, or Docker when that isn't installed. Browser checks need `npx playwright install chromium` once. For screenshots on a pull request, follow the [PR screenshot guide](docs/pr-screenshots.md).

| When | What runs |
| --- | --- |
| Every pull request | Lint, types, formatting, all tests with Redis, the packaged Lambda, journeys and mutations the change can affect |
| Before a deploy | The same checks, or the pull request's results for the same code |
| After a deploy | The live site, requested as a bot |
| Nightly | Every journey, every page and post, every link, and the contracts against live data |
| Weekly | Bombadil's random exploration and its mutations, and that Blunder Watch has two weeks of games left |


## Publish a blog post

1. Create `posts/<slug>.mdx`. The filename sets the URL. For example, `posts/triple-bypass.mdx` appears at `/blog/triple-bypass`. To rename a post later, add `formerSlug: <old slug>` to its frontmatter so the old URL redirects.
2. Add `title`, `date` and `subtitle` to the frontmatter. The subtitle is one line that appears under the title, in search results and in link previews. CI requires it on posts from 2027 on. Set `comments: false` to hide comments or `ai: no` to show the “not written with AI” note.
3. Write the post in MDX. Posts support React components, GitHub Flavored Markdown, KaTeX, and syntax highlighting.
4. Put images in `public/images/posts/<slug>/`. Use `/images/posts/<slug>/<file>` in the post. Match the filename exactly. CI checks the path because S3 treats letter case as significant.
5. Run `python3 scripts/generate-og-image.py` and then `npm run check:og`. CI requires a share card that matches the current frontmatter.
6. Commit the post, its images, and `public/images/og/<slug>.png`.

The site updates the homepage, sitemap, RSS feed, and previous/next links automatically.

### Launch a project

A project launches with a post about how it was built. The post is what's new, so it gets the homepage, the RSS feed and the announcement. The project page is the long-lived part, and stays listed in `app/utils/projects.ts`.

1. Link to the project page from the post, near the top.
2. Link back to the post from the project page.
3. After the post is live, announce it on [Bluesky](https://bsky.app/profile/tbarron.bsky.social) with the post's link, 300 characters at most. Say what's interesting about it, and use a picture or video if there is a good one. An agent can draft this, but never posts it.

## Work on a project

Store project images in `public/images/<project>/`. Use `getImageUrl("project/image.jpg")` from `~/utils/cdn`. Deployment uploads committed images to S3. CloudFront serves them from the site domain. Ordinary images have a one-day cache lifetime. Models, pizza data, and project share cards use one hour.

Tailwind CSS 4 runs through the Vite plugin. Global styles and theme settings live in `app/styles/index.css`. Use `font-neo` (Inter) for body text and `font-mono` (IBM Plex Mono) for code. Both fonts are self-hosted under the SIL Open Font License. See the [design guide](DESIGN.md) and [code standards](docs/code-standards.md).

## Build and deploy

- `npm run build` writes browser assets to `build/client/` and server code to `build/server/`.
- `npm run build:arc` also bundles the Lambda handler in `server/` with esbuild.
- `npm run dev:arc` builds and runs the production handler in the Architect sandbox at `http://localhost:8811`. To check the HTTP status for a server-rendered request, run:

  ```sh
  curl -sS -o /dev/null -w '%{http_code}\n' -A 'Googlebot' http://localhost:8811/
  ```

A push to `main` starts deployment. GitHub Actions checks the changes, calculates the footer version from commit messages, and deploys with Architect. It checks the live site before tagging a release. CloudFront routes page requests to API Gateway and Lambda. It serves compressed, cached assets from S3 under `/assets/`, `/fonts/`, and `/images/`.

See the [deployment guide](docs/deployment.md) for release and cache settings. Infrastructure settings live in `app.arc` and `preferences.arc`.
