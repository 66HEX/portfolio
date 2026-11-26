# Astro portfolio

A personal portfolio with a configurable homepage, local Markdown articles, external publications, a GitHub contribution graph and a contact form. Built with Astro, Svelte 5 islands, shadcn-svelte (Mira), Tailwind CSS and Cloudflare Workers.

## Start locally

Use Node **22.23.4+** and the pnpm version pinned in `package.json`.

```sh
pnpm install
cp .env.example .env.local
pnpm setup:check
pnpm dev
```

The site runs without service credentials. Live GitHub data needs a token; sending contact messages needs Resend and Turnstile. `pnpm setup:check` reports missing variables without displaying their values. Remove an integration's section from the configuration if you do not need it.

## Make it yours

Everything you edit to personalize the portfolio lives in [`src/portfolio/`](src/portfolio/). `src/lib/` holds the implementation.

Start with [`src/portfolio/config.ts`](src/portfolio/config.ts). It contains the owner's name, role, domain, social accounts, language, homepage section order, Writing limit and hero shader settings.

Then edit the section text and items in [`src/portfolio/sections/`](src/portfolio/sections/). Replace the avatar, experience logos, favicon, résumé and OG logo. Personal project descriptions, posts and testimonials are examples from the original portfolio; they are not generated from the owner's name.

| Task                                           | Where                                       |
| ---------------------------------------------- | ------------------------------------------- |
| Identity, domain, section order and visibility | `src/portfolio/config.ts`                   |
| About, experience, projects and interface copy | `src/portfolio/sections/`                   |
| Local articles                                 | `src/portfolio/posts/**/*.mdx`              |
| External publications and service names        | `src/portfolio/publications.ts`             |
| Colors, spacing and typography tokens          | `src/styles/layout.css`                     |
| Font files and HTML preload                    | `static/fonts/`, `src/layouts/Layout.astro` |
| Deployment name and domains                    | `wrangler.jsonc`                            |

## Write a post

```sh
pnpm post:new "My first article"
pnpm dev
```

This creates `src/portfolio/posts/my-first-article.mdx` as a draft. Preview it at `/blog/my-first-article`; set `published: true` when ready. Existing files are never overwritten. No route, import or sitemap registration is needed.

[Writing guide](docs/writing.md): frontmatter, code languages, images, tables, custom Svelte components, external articles and publishing.

## Commands

| Command                             | Purpose                                                 |
| ----------------------------------- | ------------------------------------------------------- |
| `pnpm dev`                          | Validate content and start the development server       |
| `pnpm post:new "Title"`             | Create a draft; supports `--slug` and `--date`          |
| `pnpm config:check`                 | Validate settings, posts and external publications      |
| `pnpm setup:check`                  | Validate content and report local integration setup     |
| `pnpm tweets:sync`                  | Explicitly refresh the testimonial cache from X         |
| `pnpm check`                        | Validate content and check Astro, Svelte and TypeScript |
| `pnpm lint`                         | Check source with ESLint                                |
| `pnpm test`                         | Run unit and content regression tests                   |
| `pnpm format` / `pnpm format:check` | Format or check formatting                              |
| `pnpm test:browser`                 | Run homepage and article browser regression tests       |
| `pnpm verify`                       | Run checks, lint, unit tests, build and browser tests   |
| `pnpm build`                        | Build the Cloudflare Worker and static assets           |
| `pnpm preview`                      | Run the built Worker locally                            |
| `pnpm deploy`                       | Deploy the built output with Wrangler                   |

Builds use the committed testimonial cache and do not fetch X. Refresh it deliberately and commit the result with content changes; failed requests keep the previous cached entries.

Before running browser tests for the first time, install the Playwright browsers:

```sh
pnpm exec playwright install chromium firefox webkit
pnpm test:browser
```

The suite builds the site and starts a local HTTPS Worker preview on port 4179. It covers image and video lightboxes in Chromium, Firefox and WebKit, including mobile Chromium and WebKit viewports. Mobile projects emulate the browser environment; they do not replace checks on physical phones. To run one project, use `pnpm test:browser --project=chromium`. Failed tests save screenshots and traces in `test-results/`.

## Deploy

1. Set `portfolio.url`, then change the worker name and custom domains in `wrangler.jsonc`.
2. Run `pnpm verify`.
3. Configure the required Cloudflare environment variables and secrets described in [configuration](docs/configuration.md#integrations-and-secrets).
4. Run `pnpm deploy`.

`wrangler.jsonc` currently targets the original author's domains. Change or remove its `routes` before deploying your own copy. The portfolio serves its routes and public assets from the domain root.

## Rendering

Astro serves the homepage on Cloudflare Workers and renders article pages from the MDX collection. The hero, contribution graph, testimonial carousel and contact form hydrate as Svelte islands. Static homepage sections and article prose arrive as HTML.

## Maintenance

Generated shadcn components live in `src/lib/components/ui/`; add components with `pnpm exec shadcn-svelte add <component>`. Feature-specific code lives in `src/lib/features/`. `.astro/` and `dist/` are generated and should not be edited or committed.

UI icons use Nucleo UI Outline 18 and Nucleo Social Media. Add SVG definitions to [`src/lib/components/icons/data.ts`](src/lib/components/icons/data.ts), include the exact Nucleo source filename or library name in a comment, and render them with `IconRenderer.svelte`. When adding or regenerating a shadcn component, replace its generated icon imports with these shared definitions.

The [Stack Sans](https://github.com/DylanYoungKoto/Stack-Sans) font files include their SIL Open Font License in `static/fonts/StackSans-LICENSE.txt`.

MIT License. See [LICENSE](LICENSE).
