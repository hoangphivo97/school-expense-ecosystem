# GEMINI.md — School Expense Ecosystem

Enterprise university governance and procurement platform built as an **Nx Monorepo**:

- **Frontend Host**: Angular 22+ (`apps/mfe-shell-angular`) with Signals, Reactive/Signal Forms, Angular Material, and Transloco (`en` / `zh-TW`).
- **Frontend Plugins**: React 19+ plug-and-play Micro-Frontend (`apps/mfe-remote-react`, `libs/**/ui-react`) mounted via Module Federation Extension Slots.
- **Backend Core**: NestJS (`apps/backend`, `libs/**/features-backend`, `libs/**/data-access-backend`, `libs/**/guards-backend`) with Hexagonal Repository abstractions, Firebase Auth + JWT Custom Claims, and App Check.
- **Persistence & Currency**: Cloud Firestore + Cloud Storage; all monetary amounts are denominated in **TWD**.

---

## 1. Ubiquitous Language & Institutional Hierarchy

- **Treasury & Budget Hierarchy**:
  `SCHOOL_TREASURY` ➔ `FACULTY_BUDGETS` (aliased as `DepartmentFund` in backend repositories/policies, scoped by `FacultyId`: `FIT`, `FBE`, `FLL`, `FET`, `FAD`, `FLA`) ➔ `PROJECTS` ➔ child `EVENTS` (when `fundingType === 'PROJECT'`).
- **Funding Channels**:
  - `SCHOOL`: Requires Dean review + Finance approval & institutional treasury lock.
  - `FACULTY`: Approved by Faculty Dean within departmental budget.
  - `OUTSOURCE`: External funding with zero school budget cap.
  - `PROJECT`: Child event funded strictly from parent project's `availableBalance`.
- **Contextual Membership (ABAC)**:
  - Requesters (`STUDENT`, `TEACHER`, `STAFF`) must hold an active `ACTIVITY_MEMBERS` record (`LEADER`, `ADVISOR_TEACHER`, `MEMBER`)—joined via `JOIN_CODES` or creator assignment—before submitting procurement requests.

---

## 2. Core Financial Invariants (Two-Phase Ledger)

Every `Project` and `Event` maintains coupled TWD balances obeying:
`availableBalance = totalBudget - holdBalance - spentBalance`

1. **Phase 1 — Pre-Procurement Draft (`DRAFT` ➔ `PENDING_TEACHER_REVIEW` ➔ `PENDING_DEAN_APPROVAL` ➔ `AUTHORIZED_FOR_PURCHASE`)**:
   - Requester submits itemized `ProcurementItem[]` (`itemName`, `quantity`, `estimatedUnitPrice`). Receipt upload is **strictly forbidden** in Phase 1.
   - Assigned `ADVISOR_TEACHER` validates items (`REVISION_REQUIRED` returns draft to requester).
   - **Dean Approval (`AUTHORIZED_FOR_PURCHASE`)**: Executes an atomic transaction `holdBalance += totalEstimatedAmount` and `availableBalance -= totalEstimatedAmount`.
2. **Phase 2 — Settlement & Taiwan e-GUI (`PENDING_FINANCE_APPROVAL` ➔ `PENDING_DISBURSEMENT`)**:
   - Requester uploads physical/electronic Taiwan GUI invoice and enters actual spent amounts (`varianceAmount = totalActualAmount - totalEstimatedAmount`).
   - **e-GUI Engine Checks**: Buyer Tax ID must equal `04126516`; `(invoiceNumber, invoiceDate)` must be unique in `INVOICE_REGISTRY` (enforced via deterministic composite document ID).
   - **Finance Final Audit**: Atomically releases `holdBalance -= totalEstimatedAmount`, commits `spentBalance += totalActualAmount`, and restores surplus `(totalEstimatedAmount - totalActualAmount)` to `availableBalance`.
3. **Phase 3 — Payout Execution (`DISBURSED`)**:
   - `CASH`: Atomic counter appointment slot booking (daily quota `< 100`) ➔ `CASH_SLOT_BOOKED` ➔ counter verification ➔ `DISBURSED`.
   - `BANK_TRANSFER`: Bulk wire export ➔ `DISBURSED` (or `PAYMENT_FAILED` ➔ retry after bank account update).

---

## 3. RBAC & ReBAC Access Control Matrix

- **`ADMIN` (Lv0)**: Manages user onboarding & account lifecycle (`ONBOARDING` ➔ `PENDING_APPROVAL` ➔ `ACTIVE` / `SUSPENDED` / `REJECTED`). Cannot mutate budgets or approve expenses.
- **`FINANCE_OFFICER` (Lv1)**: Manages `SCHOOL_TREASURY`, commits `SCHOOL` project funding, performs final e-GUI audit, and executes disbursements.
- **`FACULTY_DEAN` (Lv2)**: Restricted strictly to `user.facultyId` (enforced via `BudgetAccessPolicy`); approves `FACULTY` projects and authorizes Phase 1 procurement budget holds.
- **`END_USER` (Lv3 — Student / Teacher / Staff)**: Restricted to enrolled `ACTIVITY_MEMBERS` scope; only the project/event's assigned `ADVISOR_TEACHER` can execute `PENDING_TEACHER_REVIEW`.

---

## 4. Universal Engineering & Output Standards

- **English Code Artifacts**: Write all code comments, identifiers, and domain exception messages in **English**.
- **Minimal Diffs**: When modifying existing files, output only the changed lines with 1–2 surrounding lines of context rather than rewriting entire files.
- **Verify Before Importing**: Always check `tsconfig.base.json` and target library barrels (`src/index.ts`) before importing; never invent unverified file paths, routes, or symbols.
- **Pragmatic YAGNI (Co-location First)**: Keep single-use helpers, mappers, and UI checks co-located inside their owning file. Extract into separate `policies/`, `mappers/`, or `validators/` files only when reused across 2+ places or exceeding ~35 lines.

---

## 5. Rules & Workflows Routing

- **Nx Monorepo Boundaries & Tags**: `tools/ai-reviewer/rules/nx-boundaries.rules.md`
- **Angular v22+ Frontend**: `tools/ai-reviewer/rules/angular.rules.md`
- **React 19 Plug-and-Play MFE**: `tools/ai-reviewer/rules/react.rules.md`
- **NestJS Backend & Policies**: `tools/ai-reviewer/rules/nestjs.rules.md`
- **Firestore & ACID Transactions**: `tools/ai-reviewer/rules/firestore.rules.md`
- **Automated PR Gatekeeper**: `tools/ai-reviewer/rules/pr-review-gatekeeper.rules.md`

### Workspace Workflows & Deep Reference Docs

- `/architect-plan` (`.agents/workflows/architect-plan.md`): Run before implementing large features to generate a low-token Technical Blueprint.
- `/sync-state` (`.agents/workflows/sync-state.md`): Run periodically after milestones to update `CURRENT_STATE.md` from git history.
- **Architect Plan** (`tools/ai-reviewer/rules/architect-plan.md`): Read and follow before implementing large features to generate a low-token Technical Blueprint.
- **Sync State** (`tools/ai-reviewer/rules/sync-state.md`): Read and follow periodically after milestones to update `CURRENT_STATE.md` from git history.
- `tools/ai-reviewer/shared-catalog.md`: Shared tokens, utilities, and reusable cross-domain catalog.
- `ARCHITECTURE.md`: Full Mermaid state machines, ER schema, and RBAC/ABAC matrix (consult when modifying multi-step state transitions or cross-domain ledgers).
- `CURRENT_STATE.md`: Bilingual (`EN` / `zh-TW`) capability completion tracker.
- `FUTURE_EXPANSIONS.md`: Planned Phase 2+ / backlog architectural extensions.
