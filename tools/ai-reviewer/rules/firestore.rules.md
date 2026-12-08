# PERSISTENCE & FIRESTORE TRANSACTIONAL SAFETY RULES

Enforce database-agnostic domain boundaries, strict encapsulation, cost guardrails, and ACID transaction safety across all persistence layers.

## 1. Hexagonal Repository Pattern & Database Portability
- **Mandatory Abstract Contracts (`repositories/abstracts/`)**:
  - Every domain entity repository MUST define an `abstract class` contract inside `libs/<domain>/data-access-backend/src/lib/repositories/abstracts/<entity>.repository.ts` (e.g., `abstract class DepartmentFundRepository`).
  - Abstract contracts MUST remain 100% database-agnostic: they must NEVER extend `BaseFirestoreRepository` or reference Firestore types, queries, or cursors.
  - Multi-entity atomic operations (e.g., updating a fund balance and appending an audit ledger record) must be exposed as cohesive atomic methods on the abstract contract (e.g., `createFundWithAudit`, `adjustBalanceWithAudit`).
- **Infrastructure Adapters (`repositories/infrastructure/`)**:
  - Concrete Firestore implementations MUST reside exclusively inside `repositories/infrastructure/firestore-<entity>.repository.ts` (or `firebase-<entity>.repository.ts`).
  - **Base Class Hierarchy & Domain Scoping**:
    1. **Global Shared Base (`@school-expense-ecosystem/shared/data-access-backend`)**:
       - `BaseFirestoreRepository<T extends BaseEntity>`: The ONLY shared base repository permitted across business domains (`finance`, `admin`, `expenses`, etc.).
    2. **Domain-Specific Base (`libs/projects/data-access-backend`)**:
       - `FirebaseBaseRepository<T extends JoinableEntity>`: Belongs EXCLUSIVELY to `scope:projects` for joinable entities (`ProjectItem`, `EventItem`). Repositories outside `scope:projects` must NEVER extend it.
- **Zero SDK Leaks**:
  - Injecting `'FIRESTORE_INSTANCE'` or importing `firebase-admin/firestore` outside `repositories/infrastructure/` is strictly prohibited.
  - Services, controllers, and frontend layers must NEVER handle `DocumentSnapshot`, `QuerySnapshot`, or `DocumentReference`.

## 2. Financial Safety & Transaction Isolation
- **Mandatory Transactions**: Any mutation involving financial balances, budget caps, fund allocations/deductions, or audit ledger entries MUST execute atomically inside `this.db.runTransaction()` within the infrastructure repository.
- **Atomic Deltas & Preconditions**:
  - Use `FieldValue.increment()` for concurrent numeric counters within transaction boundaries.
  - Validate entity state preconditions inside the transaction read step (e.g., verifying `status === DepartmentFundStatus.ACTIVE` and `remainingBudget >= amount`) before executing writes.
- **Optimistic Locking**: Concurrent state transitions must verify `updatedAt` timestamps or document preconditions to prevent race conditions.

## 3. Query Protection & Cost Control
- **Mandatory Safe Limit**: Every list and search query MUST enforce a hard upper bound via `.limit(safeLimit)` (e.g., `Math.min(100, Math.max(1, limit))`) to prevent unbounded reads.
- **Database-Agnostic Cursor Pagination**:
  - Abstract repository signatures must accept opaque primitive cursors (`cursor?: string`) and return `{ items: T[]; nextCursor: string | null }`.
  - Firestore adapters internally resolve the cursor token into `.startAfter(cursorDoc)` without leaking `DocumentSnapshot` to the service layer.
- **Server-Side Filtering**: Filter by indexed fields (e.g., `year`, `facultyId`, `status`) in Firestore queries rather than fetching broad collections and filtering in memory.