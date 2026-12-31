# Audit Support — Development Guide

Client-side SPA for on-site audit debriefs. Lives at `/auditsupport` in the OmniHub static hub (Ommani11/omnihub). No backend; all state in `localStorage`.

## Purpose
Map imported audit findings → 51-question coaching bank → per-person verbal debriefs (executives + cumulative supervisors) → branch summary → exportable Kahoot! quiz.

## File layout
```
auditsupport/
├── index.html          # 4-step shell, SheetJS CDN, view sections
├── styles.css          # CSS variables, cards, tables, debrief/Kahoot UI
├── app.js              # All logic (~100 KB, single file)
└── questions.json      # 51-question bank + metadata
```

Served statically at `/{slug}`. Root OmniHub landing links to `/auditsupport`.

## Tech stack
- Vanilla JS (no build step)
- SheetJS (`xlsx.full.min.js`) for XLSX/CSV import + Kahoot! export
- localStorage (`omnihub_auditsupport_v1`)
- Print CSS for personalised PDFs / summary PDFs
- Google Fonts (Fraunces + Source Sans 3)

## State shape (`createDefaultState`)
```js
{
  meta: { branch, auditDate, auditor },
  supervisors: [{ id, name, title }],
  rawInput: '',
  findings: [],                    // parsed rows + mapping
  responses: {},                   // { personKey: { qid: { verdict, notes } } }
  openingResponses: {},            // { personKey: { oqId: text } }
  activeView: 'import',            // import | debriefs | summary | kahoot
  activePersonKey: null,
  hideAnswers: false,
  kahoot: {
    showAnswers: true,
    items: []                      // { qid, included, isExtra, question, options, correct_index, time_limit_seconds }
  }
}
```

- `personKey` format: `exec:${name}` or `sup:${id}`
- Findings carry `questionIds[]`, `confidence`, `suggestions`
- Responses: `verdict` = `'correct' | 'incorrect' | null`

## Question bank (`questions.json`)
Top-level: `framework_version`, `entity` ("Eastern Western Motor Group"), `total_active_questions: 51`, `questions[]`, `parked_items[]`.

Each question:
- `question_id` (e.g. "Q01")
- `topic`, `u5_mappings[]`, `risk_codes[]` (RB, TCF, RKE, OBS…), `applicable_roles[]`
- `verbal_coaching`: `{ question, answer, why_it_matters, correct_action }`
- `kahoot`: `{ question, options[], correct_index, time_limit_seconds }`

Loaded via `initQuestionBank()` → `setQuestionBank()`. Manual upload fallback if fetch fails.

## Core flows

### 1. Import & Mapping
- Paste TSV / upload CSV or XLSX (multi-sheet picker)
- `parseDelimited` + `rowsToFindings` (heuristic column detection)
- `autoMapFinding(finding)`:
  - Tokenise + expand domain terms (CD → customer declaration, CDD, etc.)
  - Score: exact `u5_mappings` (1000), token overlap, domain regex boosters
  - Confidence: exact ≥1000, high ≥150, medium ≥70, else review
  - Returns `{ primary, confidence, suggestions: top-4 }`
- UI: include/exclude, multi-select questions, re-run auto-map

### 2. Verbal Debriefs
- `getAllPeople()` → executives (from findings) + supervisors
- Per-person: opening questions + mapped questions with findings context
- Verdict buttons + notes; toggle hide model answers
- Personalised PDF print

### 3. Summary
- KPIs, per-person scores (correct/incorrect/pending), topic breakdown
- Opening-question themes
- CSV + PDF export

### 4. Kahoot!
- `syncKahootFromAudit()` builds items from unique mapped questions
- Preserves user edits (order, included, isExtra, text, options, time, correct)
- Char limits: question 120, options 75
- Times: 5/10/20/30/60/90/120/240 s
- Export XLSX (Kahoot! template format), copy text, print sheet

## Persistence & events
- `loadState` / `saveState` on every meaningful change
- `renderAll()` switches views + updates badges
- `bindEvents()` covers nav, meta, supervisors, import, mapping, debriefs, Kahoot, exports, session backup/restore, reset

## Extension points
- **New risk codes / mappings**: edit `questions.json` (`u5_mappings`, `risk_codes`)
- **Better auto-map**: extend token expansion + domain regex in `autoMapFinding`
- **New views**: add tab + `activeView` case + renderer + any export
- **State fields**: merge in `loadState` / `createDefaultState`
- **Kahoot extras**: bonus questions already supported via `isExtra`
- **Print**: CSS `@media print` + dedicated print functions

## Running / testing
- Static host (Vercel, etc.) or local server so `/auditsupport/questions.json` resolves
- Sample TSV button for quick start
- Session JSON export/import for backup
- All data stays in the browser; no server calls after initial bank load

## Notes
- Single large `app.js` — consider modularising if it grows further
- Column detection is heuristic; expected headers include Worksheet Name, Audit Area, Original Comment, Code, Correct action, Unified Description
- Privacy: client-side only (explicit in UI)

---
*Added 2026-12-31. Last reviewed against main branch structure. Update this file when major flows or data shapes change.*
