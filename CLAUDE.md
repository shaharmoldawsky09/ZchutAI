# CLAUDE.md – ZchutAI

This file guides Claude Code in this project. Everything needed to run it is below.

## Environment and preview

- **Two services, two folders.** `frontend/` (pages in `frontend/website/`, plus `server.js`, which serves `dist/` and proxies `/api/*` and `/forms/101.pdf` to the backend) and `backend/` (the Node API in `backend/server/`, Neon scripts and tests). Each has its own `package.json`; run `npm install` in both.
- Node 22.20+ (`brew install node`). Backend: `cd backend && npm run db:setup` (once; safe to repeat), `npm run start:local` (http://localhost:3001), `npm run test:e2e`. Frontend: `cd frontend && npm run build`, then `BACKEND_URL=http://127.0.0.1:3001 npm start` (http://localhost:3000; rebuild after editing `website/`).
- **Railway** (project ZchutAI): environments `production` (branch `main`) and `dev` (branch `dev`), each with services `frontend` (root `/frontend`) and `backend` (root `/backend`). Backend variables: the `.env.local` values plus `HOST=::` and `PORT=3001`. Frontend variables: `HOST=::` and `BACKEND_URL=http://backend.railway.internal:3001`. Add each public domain to `allowedOrigins` in `backend/neon.ts`.
- Secrets come from `.env.local` (`neon env pull`), which is gitignored. The repository is public: never commit it.
- The static site alone still runs without Node, with the waitlist disabled. Serve it over HTTP (the ES modules don't load from `file://`):

```bash
/usr/bin/ruby -run -e httpd website --bind-address=127.0.0.1 --port=8765
```

- Claude's preview server cannot read files under `~/Desktop` (`getcwd: Operation not permitted`). In that case copy `frontend/website/` into the session scratchpad, serve the copy, and re-copy after every edit. For the Browser pane, put the command in `.claude/launch.json` (not committed) and start it with `preview_start`.
- Site tests are `frontend/website/tests.html`, opened through either server. `backend/tests/e2e.mjs` covers the Neon services.

## What this is

ZchutAI is a Hebrew RTL site for an Israeli benefits app. The MVP form-filling pipeline runs **in the browser**; the server-side features are the waitlist and accounts (`backend/server/`). Product documents: `מסמך אפיון מוצר - ZchutAI.pdf` and `stitch_zchutai_product_requirements_document/zchutai_prd.md`.

| Page | Purpose |
|---|---|
| `frontend/website/index.html` | Marketing page and waitlist (`js/waitlist.js`; disabled when the Node server isn't there). `apps-script/waitlist.gs` is the older Google Sheets option and is no longer wired |
| `frontend/website/check.html` + `js/check.js` | Quick reservist eligibility check (`rules.js` + the catalog) |
| `frontend/website/apply.html` + `js/apply.js` | MVP wizard: track, documents, questions, eligibility, then an official form filled and audited |
| `frontend/website/benefits.html` + `js/benefits-ui.js` | Private-company benefits: at most 10 results and a closed command set for redemption |
| `frontend/website/account.html` + `js/account.js` | Sign-up, sign-in and sign-out; unavailable without the Node server |
| `js/session.js` | Recognizes a signed-in user on every page: header greeting, and on `apply.html` the tracks and a suggested first name |
| `frontend/website/accessibility.html`, `js/a11y.js` | Draft accessibility statement (contact details still placeholders) and the layer every page loads: skip link, hidden icons, preferences menu |
| `frontend/website/students.html`, `logos.html` | Marketing page and logo sheet |
| `frontend/website/tests.html` | The only tests. Open through the preview server; the heading shows `N passed, M failed` |

## Neon (server side)

Project `restless-salad-25116236` (`aws-eu-central-1`), branch `production`; services are declared in `backend/neon.ts` and applied with `neon deploy`. A project's region can't be changed, and the privacy copy says the data is in the EU.

- **Auth:** Neon Auth (email and password). The browser talks only to `server/account.js`, which proxies to `NEON_AUTH_BASE_URL` and keeps its own HttpOnly cookie, because Neon's cookie would be third-party. `account_profiles` holds the segment. Password reset: a 6-digit code that Neon Auth emails (`/api/account/forgot-password`, `/api/account/reset-password`); asking for a code always answers the same, capped per address and per email, and `npm run test:reset` covers it. The shared Neon sender uses Neon's English template and may land in spam; a custom email provider is the production fix. No email verification or account deletion yet.

- **Postgres:** table `waitlist` (`backend/db/schema.sql`), node-postgres over the pooled URL (`backend/server/db.js`).
- **Realtime:** `server/server.js` seals one `count(*)` query; the browser subscribes and receives a number only. Allowed origins are in `backend/neon.ts` (currently `http://localhost:3000`).
- **Object Storage:** private bucket `uploads`, public files only (`backend/server/storage.js`); the server reads `forms/101.pdf` from it and falls back to the local copy. After replacing the PDF, run `npm run db:setup`.
- The site is not hosted publicly with these services. Deletion requests for waitlist rows are manual.

## The apply.html pipeline

The spec's multi-agent flow, all deterministic. **There is no LLM in the pipeline.** The only LLM is the optional voice agent (see Data policy). "Agent" here means a separate code stage.

1. **Extraction (Agent 1):** `ocr-core.js` reads PDF text with pdf.js, or runs Tesseract on images and scans, both loaded from a CDN. `ocr-docs.js` holds pure parsers (`parsePayslip`, `parse106`, `parseArnonaBill`, plus `parse3010` from `ocr3010.js`). Each returns fields shaped `{value, source, confidence}`.
2. **Questions (Agent 1):** `intake.js` `missingFields()` builds a closed questionnaire from `FIELDS` in `schemas.js`. There is no free-text chat.
3. **Rule engine:** `rules.js` (reservists, three-valued `true/false/null` logic, `maybe` status) and `rules-family.js` (income-test arnona, child credit points, reservist credit points, daycare). Pure functions only, with no DOM and no network.
4. **Populator (Agent 2):** `pdf-fill.js` uses pdf-lib, fontkit and Noto Sans Hebrew from jsDelivr. The official forms have no AcroForm, so values are drawn at the coordinates in `forms/registry.json`.
5. **Auditor (Agent 3):** `auditor.js` reads the generated PDF back, recomputes child counts and validates IDs, then returns `confidence_score` (0–100) and `discrepancies`. The weights are in `WEIGHTS`.
6. **Orchestrator:** `pipeline.js` (`buildProfile → evaluateAll → formsFor → formValues → populateAndAudit`).
7. **Vault:** `vault.js` stores data in IndexedDB with AES-256-GCM. The key comes from WebAuthn PRF (Face ID) when available, otherwise from a passphrase (PBKDF2). There is no recovery.

## Working with the PDF forms

- Only **Form 101** (`forms/101.pdf`, from gov.il) is filled as a PDF. Arnona, daycare and the assistance fund are `online-only`: the system shows the values ready to copy, plus a link and instructions. **Do not invent a PDF** for a form that has no official one.
- Coordinates are in PDF points from the bottom-left. `repeat` + `dy` expands child rows, with `{i}` in the key. Item 7 is for the parent who receives the child allowance (`parentRole: 'mother'`), item 8 for the other parent.
- **Hebrew in pdf-lib:** fontkit already lays out Hebrew right to left. `visualRuns()` arranges the runs in visual order, and `segments()` reverses Hebrew back to logical order before drawing. Don't reverse twice (a past bug that produced "ילארשי"). Characters missing from the font subsets get ASCII substitutes in `asciiFallback`.
- After moving a coordinate, check visually: produce a PDF in the browser, render it with pdf.js to a canvas, and take a screenshot. Re-copy to the preview and reload (modules are cached; add `?run=N` to the URL).
- Every PDF gets a disclaimer strip on every page and an instructions page marked "לא להגשה" (not for submission). The system never signs: the user signs and submits.

## Data policy

- Every number comes from a JSON file with a source: `data/reservist-benefits.json` (reservists) and `data/family-tables.json` (family). Each source has `url` and `type: official|secondary`, a table that wasn't checked against an official source gets `verified: false` and a `note`, and the UI shows "מקור משני" (secondary source).
- Known gaps (as of 10.12.2026):
  - The arnona discount percentages (90/70/50/30) come from כל־זכות. The 2026 regulations copy that was found (Lehavim council) contradicts itself.
  - The table mapping daycare per-capita income to tier hasn't been published as data (`tiers: null`), so the engine computes per-capita income and sends the user to the official simulator. If a table is found, add it as `[{maxPerCapita, tier}]`.
  - The child credit points table comes from כל־זכות and covers 2026 (242 ₪ per month per point).
- Don't add a number without a source, and don't present an estimate as fact.
- **Voice agent (`feature/voice-agent`):** the one place an LLM is used. `backend/server/voice.js` mints a 60-second OpenAI Realtime client secret for a signed-in user only; the browser then talks to OpenAI over WebRTC (`js/voice-ui.js`). Only microphone audio and its transcript leave the browser, after a consent dialog. The agent has a closed tool set (`js/voice-agent.js`, mirrored in `backend/server/voice-config.js`): go to a page, fill the non-identifying `check.html` fields, run the check, read the results. It never decides eligibility. Env: `OPENAI_API_KEY` (never commit), `VOICE_ENABLED=0` as the kill switch, `VOICE_MODEL` (default `gpt-realtime-2.1`). The Realtime event names live in `EVENTS` in `voice-agent.js`; they were not verified verbatim against OpenAI docs.
- **Privacy:** documents and wizard answers never leave the browser. The exceptions are the waitlist form (name, email, segment) and accounts (the same, plus the password, which Neon Auth stores hashed), which the user approved and the pages disclose. Don't send anything else, and don't put user data in object storage or in a live query. The voice agent is a third exception: audio and its transcript go to OpenAI, only after consent.

## Private benefits

- `js/private-benefits.js` holds pure matching and command parsing; `data/private-benefits.json` holds providers, follow-up questions and benefits. No LLM, so it costs no tokens at run time.
- Add only what was read on the company's own public page, with `url`, `checkedAt` and `validUntil` when published. Skip pages that are blocked, members-only or unreadable; never fill a figure from memory or a third-party site. The data is a manual snapshot.
- Redemption only prepares: steps, a copy button and the official link (`https` on the provider's domain, enforced by `safeUrl`). The feature never signs in, submits or stores anything.
- Not covered as of 12.12.2026: Isracard (blocks automated access), Hever (unreadable), Cellcom, Partner, HOT Mobile, Migdal, Menora, Clal, Phoenix (nothing verified).

## Design and copy

- Civic Trust tokens in `assets/theme.js` (Tailwind CDN): `brand`, `ink`, `money`, `warn`, `canvas`, `line`. Source: `stitch_zchutai_product_requirements_document/civic_trust/DESIGN.md`. Fonts: Rubik and Material Symbols.
- Contrast: `#059669` is for large amounts and icons only. Small text and buttons use `money-strong` (`#047857`). Form fields use a `#64748B` border. More in `frontend/website/design-review.md`.
- Copy is Hebrew in the plural ("מגיע לכם") or with a slash ("עובד/ת"), short and plain, with no hype and no promised amount. Every screen keeps the legal disclaimer (`apply.html` has it in a fixed footer).
- Accessibility (IS 5568, WCAG 2.1 AA): every new page loads `js/a11y.js`; update `accessibility.html` when what is or isn't accessible changes.  The self-check against the standard is `frontend/website/accessibility-check.md`.
- Accessibility: focus moves to the heading on each step change, statuses use `role="status"`, and status is never shown by color alone.

## Adding a form

1. Get the official PDF, with the user's approval, into `frontend/website/forms/`.
2. Add an entry to `forms/registry.json` (`id`, `kind`, `required`, `instructions`, `fields`), then link it to benefits through `benefits`, and through `formId` in `evaluateAll`.
3. Add the value mapping to `formValues()` in `pipeline.js`, plus tests in `tests.html` for the mapping and the auditor.
