# OmniHub — Agent Cooperation Instructions

This file provides standing instructions and shared context for AI agents and platforms working on the OmniHub repository. Follow these rules to keep changes consistent, avoid breakage, and preserve the project's privacy and structure.

## Project Overview

OmniHub is an umbrella site that hosts a collection of small, self-contained work tools. All tool pages remain static HTML/CSS/JS served directly from their top-level directories with no frontend build step or framework, paired with lightweight server-side access control (`proxy.js` Routing Middleware, `lib/auth.js`, and 3 Node.js functions under `api/`) backed by Supabase (`VRSNT` project, isolated `omnihub_*` tables).

- **Repository**: `Ommani11/omnihub` (GitHub)
- **Live site**: https://omnihub-rust.vercel.app
- **Hosting**: Vercel (auto-deploys from the `main` branch)
- **Owner**: Andrew Wright (Ommani11)
- **Purpose**: Internal / private work tools under one roof. Not a public product site.

Each tool lives in its own top-level directory and is served at `/{slug}`.

## Critical Technical Constraints

### URL Handling (cleanUrls + trailingSlash)

`vercel.json` sets:
- `"cleanUrls": true`
- `"trailingSlash": false`

This means `/toolname` serves `toolname/index.html` without a trailing slash.

**Consequence**: Relative paths (`./styles.css`, `./app.js`, `./documents.json`) resolve incorrectly when the URL has no trailing slash. They resolve against the parent path instead of the tool directory.

**Rule**: Always use **absolute paths from the site root** for assets inside a tool directory.

Examples:
- Correct: `href="/aah/styles.css"`, `src="/aah/app.js"`, `fetch('/aah/documents.json')`
- Incorrect: `href="./styles.css"`, `src="./app.js"`, `fetch('./documents.json')`

This has already caused rendering failures. Do not reintroduce relative asset paths.

### Privacy & Indexing

The entire site is intentionally private:
- `robots.txt` disallows all crawling (`Disallow: /`) for `*` and named AI crawlers.
- `vercel.json` injects `X-Robots-Tag: noindex, nofollow, noai, noimageai` on every path.
- Individual pages may also carry matching meta robots tags.

Do not remove or weaken these protections. Do not add sitemap references or public linking instructions.

## Directory & Naming Conventions

| Path | Purpose | Linked on umbrella? |
|------|---------|---------------------|
| `/` (`index.html`) | Umbrella landing page with tool cards | — |
| `/sddms`, `/ewldochub`, `/filecheck`, `/vulnerablecustomer`, `/financereflectionguide`, `/auditsupport`, `/aah`, `/gcm` | Individual tools | Yes (unless explicitly excluded) |
| `/finprom` | Locked Financial Promotions Report Pack | **No** (unlinked) |
| `/login`, `/admin` | Auth gateway & admin lock/invite console | Header pill only (`/login`, `/admin` shown to admins) |
| `/personal` | Private personal pages | **Never** |
| External links | Some cards point to other Vercel apps | Yes (external) |

### Adding a New Tool
1. Create a new directory named with a short, lowercase slug (e.g. `newtool/`).
2. Add `index.html` (and any assets) inside it.
3. Use absolute paths for all assets: `/newtool/styles.css`, etc.
4. Match the existing visual language where practical (see Styling below).
5. Add a card to the root `index.html` **only if the user explicitly asks for it**.
6. Update `README.md` with a short description.
7. Do **not** add tools to the umbrella by default.

### Personal Directory (`/personal`)
- Strictly private. Never add a card or link for it on the root `index.html`.
- Used for occasional personal pages (e.g. `personal/mattress.html`).
- The stub at `/personal` may contain internal links to pages inside it.
- Same robots and noindex rules apply.

## Styling Conventions

Root and many tools share a consistent palette and typography:

```css
:root {
  --navy:  #143665;
  --deep:  #0e274a;
  --steel: #4a7fb5;
  --mist:  #d7e2ee;
  --paper: #f3f0e8;
}
```

- Headings: Fraunces (serif)
- Body: Source Sans 3 (or system sans)
- Cards use navy backgrounds, mist text, steel accents.
- Prefer matching this language when creating or editing hub-linked pages. Self-contained tools may use their own styling (e.g. Tailwind) if they are standalone.

## Deployment Workflow

1. Work on the `main` branch (or create a short-lived branch and merge).
2. Commit with clear, descriptive messages.
3. Push to `origin main`.
4. Vercel automatically deploys. Allow 1–2 minutes for the live site to update.
5. After path or asset changes, verify the live URL (hard-refresh) because of the cleanUrls path resolution behaviour.

Preferred git identity (when configuring locally):
```
git config user.name "Andrew Wright"
git config user.email "64896106+Ommani11@users.noreply.github.com"
```

## Standing Instructions for Agents

- **Do not add umbrella links** unless the user explicitly requests a tile/card on the root page.
- **Never link `/personal` or `/finprom`** from the umbrella.
- **Always use absolute asset paths** (`/slug/...`) inside tool directories.
- Preserve or strengthen privacy headers and `robots.txt`. Do not weaken them.
- Prefer small, focused commits.
- When uploading multi-file tools, place them in their own directory and do not modify the root `index.html` unless asked.
- Match existing card markup and colour tokens when editing the umbrella.
- Do not introduce frontend build steps or frameworks (`package.json` intentionally contains only `@vercel/functions` for `proxy.js` and has no `build` script). Keep `api/` small and put shared server helpers in `lib/`.
- External tool cards should use `target="_blank" rel="noopener noreferrer"`.

## File Formats & Expectations

- HTML pages are self-contained or use absolute local paths + public CDNs.
- JSON data files (when present) are fetched at runtime via absolute paths.
- Keep `README.md` updated when adding or describing tools.
- `vercel.json` and `robots.txt` are global; change them only when necessary and with clear intent.

## Current Tools (as of last update)

- `/sddms` — SDD made simple (REAL CAR briefing)
- `/ewldochub` — EWL Document Hub
- `/filecheck` — File Check work aid
- `/vulnerablecustomer` — Vulnerable Customer explainer
- `/financereflectionguide` — Finance Reflection Guide
- `/auditsupport` — Audit Support debrief & quiz tool
- `/aah` — Compliance Desk (client-side audit tool)
- `/finprom` — Account-locked Financial Promotions Report Pack (unlinked)
- `/login` & `/admin` — Supabase Auth gateway & Admin Lock/Invite Console
- External: Automotive Finance Foundation
- `/personal` — private (unlinked) personal pages

When in doubt, check the live site and the current `index.html` / `README.md` before making structural changes.
