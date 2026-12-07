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

## Unlinked / Staging Tools

- **Financial Promotions ([`/finprom`](./finprom/))**: FCA-compliant 4:5 social finance graphic generator (`/finprom/compliant_social_generator`) and Facebook finance post compliance wireframes (`/finprom/fb_finprom_wireframe`). Not yet linked from the umbrella landing page.

