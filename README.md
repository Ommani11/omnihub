# OmniHub

Landing page and umbrella for small work-related web apps.

Each tool lives in its own directory and is reachable at `/{slug}`.

| Tool | Path |
| --- | --- |
| SDD made simple | [`/sddms`](./sddms/) |
| EWL Document Hub | [`/ewldochub`](./ewldochub/) |
| File Check | [`/filecheck`](./filecheck/) |
| Vulnerable Customer | [`/vulnerablecustomer`](./vulnerablecustomer/) |
| Finance Reflection Guide | [`/financereflectionguide`](./financereflectionguide/) |
| Audit Support | [`/auditsupport`](./auditsupport/) |
| Automotive Finance Foundation | [external](https://autofinancecompliancetraining.vercel.app/) |

Convention: add `toolslug/index.html` (and any assets for that tool). The hub card on the root page links to that path.

SDD Made Simple is an internal training and reference tool for presenting the Status Disclosure Document using the REAL CAR mnemonic. It is not a customer-facing SDD substitute.

EWL Document Hub is the onboarding declaration, broker customer order form, and customer order form.

File Check is an internal work aid for ticking required checks on a document pack. It is not an official file record.

Vulnerable Customer Explainer hosts a guidance video on identifying and supporting vulnerable customers.

Finance Reflection Guide is a plain-language take-home reflection and clarity guide covering PCP, HP and PCH options, with diagrams, accessibility features, and a customer checklist.

Audit Support is a client-side on-site audit debrief tool that maps audit findings to the 51-question coaching bank, generates individual executive and cumulative supervisor verbal debriefs with personalised PDF printouts, summarises branch scores, and builds an exportable Kahoot! quiz.

Automotive Finance Foundation is an external compliance training site.

## Personal pages

The `/personal` directory is a private stub for occasional personal pages. It is deliberately not linked from the umbrella landing page. All paths, including `/personal`, are disallowed in `robots.txt` and carry `X-Robots-Tag: noindex, nofollow, noai, noimageai` headers.

## Unlinked / Staging Tools & Report Packs

- **Financial Promotions Report Pack ([`/finprom`](./finprom/))** *(account-locked & unlinked from umbrella)*:
  1. **One-Page Executive Summary (`/finprom`)**: Print-optimised A4 summary of the 290-post compliance review across 13 brands, key findings, and now/short-term/onwards group safeguard plan.
  2. **Full Compliance Review Report (`/finprom/EWMG_FB_finance_promotions_review`, optional deep-dive)**: Full 13-brand data review, figure error schedule, inferred templates, prominence analysis, and scoring decisions.
  3. **Facebook Finance Post Wireframes (`/finprom/fb_finprom_wireframe`)**: Interactive comparison deck showing why caption-based finance posts fail Facebook mobile truncation versus graphic-led layouts.
  4. **Compliant 4:5 Social Finance Graphic Generator (`/finprom/compliant_social_generator`)**: Proposed solution with deterministic PCP parser, £99 admin fee reconciliation, locked 1080×1350 Canvas renderers, companion captions, and FG24/1 audit register.
  - Row references in both reports link directly to the underlying Facebook posts via [`/finprom/post_links.json`](./finprom/post_links.json) (`Row | Link`).

## Access Control & Admin

OmniHub uses Vercel Routing Middleware (`proxy.js`), three lightweight Node.js API endpoints (`api/`), and Supabase Auth + RLS (`VRSNT` project, isolated `omnihub_*` tables) to enforce page and stub locking before CDN delivery:

- `/login`: Sign-in gateway (authorised Google accounts & invited email/password or Google accounts).
- `/admin`: Admin console restricted to active admin accounts for toggling page/stub locks, issuing copyable one-time invite links, and managing per-stub user access.
- Currently locked by default: `/finprom` (plus system-locked `/admin`).

