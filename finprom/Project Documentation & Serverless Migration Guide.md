# Compliant 4:5 Social Finance Graphic Generator

A deterministic, compliance-locked web application designed for automotive retail groups to generate FCA-compliant **1080x1350 (4:5)** social media finance graphics, finance-free companion captions, and **FG24/1** off-platform audit records.

---

## 1. Project Overview & Purpose

Advertising vehicle finance (PCP/HP) on social platforms such as Facebook carries strict regulatory obligations under the FCA Handbook (**CONC 3**), **FG24/1** (Social Media Guidance), **Consumer Duty (PRIN 2A.5)**, and the **Digital Markets, Competition and Consumers Act 2024 (DMCCA)**. Standard dealership caption templates routinely fail compliance due to Facebook's ~130-character mobile truncation fold, imbalanced promotional framing, omitted standing disclosures, or drip pricing of compulsory admin fees.

This application replaces manual design templates with a **hard-coded compliance guardrail**:
1. **Deterministic Parser & Sanitiser:** Extracts raw PCP figures pasted from a DMS or finance calculator, strips non-compliant wording (`"Illustrative Finance Example"`, `"just"`, `"only"`, `"nominal"`), and automatically applies compulsory fees.
2. **Arithmetic & Regulatory Gate:** Blocks PNG export until all 10 mandatory PCP figures reconcile to the penny, mileage/fee/lender fields are populated, and governance sign-off is attested.
3. **Locked 1080x1350 Prominence Renderer:** Renders high-contrast HTML5 Canvas graphics where the **Representative Example** strictly exceeds the headline payment's font size and visual weight (`CONC 3.5.5R(5)`).
4. **Companion Finance-Free Caption & FG24/1 Audit Register:** Generates a truncation-safe Facebook caption containing zero credit hooks and logs every approved export with a deterministic compliance hash.

---

## 2. Current Prototype Files

| File | Description |
| :--- | :--- |
| `compliant_social_generator.html` | **Main Application (Production-Ready Frontend).** Self-contained HTML5/CSS/JS workbench featuring image upload/zoom/pan (`25%`–`250%`), deterministic PCP parser, £99 admin fee auto-reconciliation, Option B (Single 4:5) & Option C (2-Slide Carousel) `1080x1350` Canvas renderers, caption generator, and `localStorage` FG24/1 audit register with CSV/JSON export. |
| `fb_finprom_wireframe.html` | **Stakeholder Compliance Wireframe.** Interactive comparison deck illustrating why caption-based finance posts fail Facebook truncation (Options A & D) versus graphic-led layouts (Options B & C). |
| `README.md` | **Project Documentation & Migration Guide** (this document). |

---

## 3. Core Compliance & Business Rules Built Into Code

When extending or maintaining this project in Antigravity, preserve the following deterministic rules in `compliant_social_generator.html`:

### A. Compulsory £99.00 Admin Fee (`COMPULSORY_ADMIN_FEE = 99.00`)
* **Rule:** All vehicle sales incur a compulsory £99 admin fee that is **never funded** (`DMCCA 2024` anti-drip pricing & `CONC App 1.2`).
* **Implementation:** `parseFinanceText()` automatically adds `£99.00` simultaneously to:
  * `Retail Cash Price` (`rawCashPrice + 99`)
  * `Customer Deposit` (`rawDeposit + 99`)
  * `Total Amount Payable` (`rawTotalPayable + 99`)
* **Effect:** Both additions cancel out so `Total Amount of Credit` and the `APR` remain unchanged. The headline renderer (`fitHeadlineWithAdminFee`) automatically inserts `(inc. £99 admin fee)` into the main title if it fits within two lines, or falls back to the mileage/spec sub-strip.

### B. Single Flat APR vs. Tiered Representative APR (`CONC 3.5.9R(3)`)
* **Rule:** Where all accepted customers receive the promoted rate (`aprStructure === 'flat'`), the 51% representative test (`CONC 3.5.6G`) does not apply and the word `"representative"` is omitted (`11.6% APR`).
* **Fallback:** Switching `aprStructure` to `'tiered'` automatically appends `"representative"` (`11.6% APR representative`) and updates the mandatory sign-off attestation to the 51% test.

### C. Prominence Hierarchy Lock (`CONC 3.5.5R(5)`)
Every item in the Representative Example must have equal prominence and **no less prominence** than any other cost-of-credit figure in the promotion:
* **Option B (Single 4:5 Graphic):**
  * Headline Bar (includes Cash Price, Monthly Payment & Deposit): **`24.5px Bold`**
  * Representative Example Figures: **`27.5px Bold`** (strictly larger)
  * Auto-Fitted Regulatory Footer (Risks, Warranty, Legal Entity, Postal Address & Credit Broker status): auto-scales up to **`23.5px` / `24px`** to fill the lower panel cleanly without exceeding the headline.
* **Option C (2-Slide Carousel):**
  * **Slide 1 (Hero):** Cash price & spec only (`34px Bold` title, zero credit triggers).
  * **Slide 2 (Finance Card):** **`26px Bold`** headline bar; Representative Example auto-scales up to **`36px Bold`**; footer auto-scales up to **`24.5px` / `25px`**.

### D. Standing Disclosures & Branch Postal Address (`CONC 3.5.3R`, `3.7.5R`, `3.7.7R`)
* Locked to the communicating FCA-authorised firm (`Eastern Western Motor Group Limited`, `FRN 310505`) plus the specific dealership branch trading name and physical street/postcode address (`BRANCH_PRESETS`).
* Includes the mandatory locked statement: **"We are a credit broker and not a lender."**

---

## 4. Antigravity Migration & Serverless Production Roadmap

The current frontend runs 100% client-side with zero external dependencies, making it immediately deployable as a static site or wrapped inside a full-stack serverless project in Antigravity.

### Recommended Hybrid Serverless Architecture
Keep the **HTML5 Canvas rendering in the browser** (zero server payload limits for 10MB+ dealership photos, instant `25%–250%` pan/zoom feedback) and connect three lightweight serverless API endpoints:

1. **`GET /api/config/branches`**
   * Serves `BRANCH_PRESETS`, `COMPULSORY_ADMIN_FEE`, and standard warranty wording from a central config file or database so Compliance can update addresses, FRNs, or fee amounts without editing frontend code.
2. **`POST /api/promotions/archive` (Replaces `localStorage`)**
   * Triggered inside `logExportToRegister()` upon PNG export.
   * Uploads the rendered `1080x1350` PNG (or `canvas.toBlob()`) to object storage (e.g., S3 / Cloudflare R2 / Supabase Storage).
   * Writes an immutable audit row (`promoId`, `timestamp`, `vehicle`, `rawPaste`, `reconciledFigures`, `aprStructure`, `branchCode`, `expiryDate`, `approverName`, `complianceHash`, `imageUrl`) to a relational database (e.g., Postgres) to satisfy **FG24/1** off-platform record-keeping rules.
3. **Authentication / SSO Middleware**
   * Gate access behind dealership SSO (e.g., Microsoft Entra ID / Google Workspace) and auto-populate `approverName` from the authenticated user's session claim.

---

## 5. Pre-Deployment QA Checklist

- [ ] Verify all branch presets in `BRANCH_PRESETS` match exact trading names and physical postal addresses on the FCA Financial Services Register.
- [ ] Confirm `COMPULSORY_ADMIN_FEE` matches current group policy (`£99.00`).
- [ ] Test an exported `1080x1350` PNG on a mobile handset (`375px` viewport width) to confirm legibility without zooming (`FG24/1` / `PRIN 2A.5`).
- [ ] Verify that pasting a caption into Facebook shows only vehicle details, cash price (inc. £99 admin fee), and non-credit highlights above the ~130-character `"See more"` fold.