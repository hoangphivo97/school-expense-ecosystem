# NX ARCHITECTURAL BOUNDARY & LIBRARY STRUCTURE RULES

Enforce monorepo taxonomy, strict encapsulation, and dependency boundaries across `school-expense-ecosystem`.

## 1. Module Boundary Constraints
- All domain and layer dependency constraints (`depConstraints`) are governed by `eslint.config.mjs`.
- Strictly reject any cross-library import that violates `@nx/enforce-module-boundaries`.

## 2. Library Classification & Responsibilities
Every domain under `libs/<domain>/` must adhere to standard layer separation:

1. **`types` (Domain Model Layer)**:
   - **Contents**: Enums, domain interfaces, entities, and API request/response payloads.
   - **Rule**: Pure leaf library; must contain zero runtime framework dependencies or business logic.
   - **Single Source of Truth**: All Backend DTOs (`features-backend/src/lib/dtos`) and Frontend API contracts must derive from interfaces defined here.

2. **`data-access` (Frontend Client Layer)**:
   - **Contents**: Signal Stores (`<feature>.store.ts`), HTTP API client services (`<feature>-api.service.ts`), and reactive state selectors.
   - **Forbidden**: NestJS services, server-side repositories, or UI components.

3. **`data-access-backend` (Backend Core Layer)**:
   - **Contents**: Domain services (`<feature>.service.ts`), repository contracts (`repositories/abstracts/`), Firestore implementations (`repositories/infrastructure/`), domain exceptions (`exceptions/`), and domain policies.
   - **Forbidden**: Angular primitives, Material modules, or browser APIs.

4. **`features` (Frontend Smart Layer)**:
   - **Contents**: Routable pages, smart containers, dialogs/drawers, and route configs (`*.routes.ts`).
   - **Forbidden**: Injecting `HttpClient` or raw `*-api.service.ts` directly (must orchestrate via Signal Stores).

5. **`features-backend` (Backend Presentation Layer)**:
   - **Contents**: NestJS controllers (`*.controller.ts`), validated DTOs (`dtos/**`), and endpoint-level decorators.
   - **Forbidden**: Business logic, financial calculations, or direct Firestore access.

6. **`ui` (Frontend Dumb/Presentational Layer)**:
   - **Contents**: Pure presentational components and stateless layouts.
   - **Forbidden**: Injecting Stores, domain services, `HttpClient`, or `Router`.

7. **`guards-backend` / `guards-frontend`**:
   - **Contents**: Authentication guards, RBAC role guards, interceptors, and execution policies.

## 3. Encapsulation & Barrel Exports
- Cross-library imports MUST use root path aliases defined in `tsconfig.base.json` (e.g., `@school-expense-ecosystem/finance/types`).
- Deep relative imports reaching into another library's internal files (e.g., `../../src/lib/...`) are strictly prohibited.
- **Cross-Domain Inheritance Prohibition**: Classes in one business domain (e.g., `libs/finance/**`) must NEVER extend classes from another business domain (e.g., `libs/projects/**`). Shared abstractions must reside in `@school-expense-ecosystem/shared/*`.