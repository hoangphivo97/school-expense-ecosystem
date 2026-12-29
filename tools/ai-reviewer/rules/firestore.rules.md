---
description: Persistence abstraction, Firestore ACID transactions, concurrency safety, and query cost guardrails
globs:
  - "libs/**/data-access-backend/**/*.ts"
  - "firestore.indexes.json"
  - "firestore.rules"
---

# PERSISTENCE & FIRESTORE TRANSACTIONAL SAFETY RULES

Enforce database-agnostic domain boundaries, strict SDK encapsulation, ACID transaction safety, and query cost guardrails across all backend persistence layers.

## 1. Hexagonal Repository Pattern & Database Portability
- **[FS-HEX-01] Abstract Contracts (`repositories/abstracts/`)**:
  - Every domain entity repository MUST define an `abstract class` contract inside `libs/<domain>/data-access-backend/src/lib/repositories/abstracts/<entity>.repository.ts` (e.g., `abstract class DepartmentFundRepository`).
  - Contracts MUST remain 100% database-agnostic: never extend `BaseFirestoreRepository` or reference Firestore types, timestamps, queries, or cursors.
  - Multi-entity atomic operations (e.g., adjusting a fund balance and appending an audit ledger record) MUST be exposed as cohesive atomic methods on the abstract contract (e.g., `adjustBalanceWithAudit`).
- **[FS-HEX-02] Infrastructure Adapters (`repositories/infrastructure/`)**:
  - Concrete Firestore implementations MUST reside exclusively inside `repositories/infrastructure/firestore-<entity>.repository.ts` (or `firebase-<entity>.repository.ts`).
  - Keep entity mapping (`toDomain` / `toPersistence`) co-located inside the concrete repository file; extract a dedicated mapper only if reused across 2 or more repositories.
- **[FS-HEX-03] Base Class Scoping**:
  - `BaseFirestoreRepository<T extends BaseEntity>` in `@school-expense-ecosystem/shared/data-access-backend` is the ONLY shared base repository permitted across business domains (`finance`, `admin`, `expenses`, etc.).
  - `FirebaseBaseRepository<T extends JoinableEntity>` in `libs/projects/data-access-backend` belongs EXCLUSIVELY to `scope:projects`. Repositories outside `scope:projects` must NEVER extend it.
- **[FS-HEX-04] Zero SDK Leaks & Serialization Boundary**:
  - Injecting `'FIRESTORE_INSTANCE'` or importing `firebase-admin/firestore` outside `repositories/infrastructure/` is strictly prohibited.
  - Services, controllers, and frontend layers must NEVER receive `DocumentSnapshot`, `QuerySnapshot`, `DocumentReference`, or Firestore `Timestamp` objects. Convert `Timestamp` to ISO-8601 strings and strip `undefined` properties inside the repository adapter.

## 2. Financial Safety & Concurrency Isolation
- **[FS-TX-01] Mandatory ACID Transactions**: Any mutation involving financial balances, budget holds/settlements, fund allocations/deductions, or audit ledger entries MUST execute atomically inside `this.db.runTransaction()` within the infrastructure repository.
- **[FS-TX-02] Read-Before-Write & Pure Callbacks**:
  - Inside `runTransaction()`, execute ALL `tx.get()` reads before ANY `tx.set()`, `tx.update()`, or `tx.delete()` writes.
  - Keep transaction callbacks pure and idempotent (Firestore retries them automatically on contention). Never trigger external API calls, storage uploads, or side effects inside a transaction.
  - Respect Firestore's hard limit of 500 document operations per transaction/batch.
- **[FS-TX-03] Derived Balance Math vs. Atomic Counters**:
  - When updating coupled ledger balances (`totalBudget`, `holdBalance`, `spentBalance`, `availableBalance`), validate preconditions (`status === ACTIVE`, `availableBalance >= amount`) on the locked snapshot and compute exact next values via `tx.update()`.
  - Reserve `FieldValue.increment()` for standalone atomic counters (e.g., join-code registration counts) that do not depend on multi-field invariant calculations.
- **[FS-TX-04] Deterministic IDs & Optimistic Locking**:
  - Enforce business uniqueness constraints (e.g., `(invoiceNumber, invoiceDate)` in `invoices_registry`) using deterministic composite document IDs checked with `snap.exists` + `tx.create()` inside a transaction—never via a preceding `.where()` query.
  - Verify `updatedAt` timestamps on concurrent state transitions to prevent lost updates.

## 3. Query Protection, Indexing & Cost Control
- **[FS-QRY-01] Mandatory Safe Limit**: Every list and search query MUST enforce a hard upper bound via `.limit(safeLimit)` (e.g., `Math.min(100, Math.max(1, limit))`) to prevent unbounded reads.
- **[FS-QRY-02] Aggregation Counts & `in` Query Chunking**:
  - Never fetch documents solely to count them (`snap.size`). Use server-side `query.count().get()` aggregation.
  - Chunk all `in` and `array-contains-any` filter arrays into batches of at most 30 items per query.
- **[FS-QRY-03] Database-Agnostic Cursor Pagination**:
  - Abstract repository signatures must accept opaque primitive cursors (`cursor?: string`) and return `{ items: T[]; nextCursor: string | null }`.
  - Firestore adapters internally resolve the cursor token into `.startAfter(cursorDoc)` without leaking snapshots.
- **[FS-QRY-04] Server-Side Filtering & Composite Indexes**: Filter by indexed fields (`facultyId`, `status`, `fiscalYear`) in Firestore queries rather than filtering collections in memory. Declare every multi-field equality + range/sort query in `firestore.indexes.json`.