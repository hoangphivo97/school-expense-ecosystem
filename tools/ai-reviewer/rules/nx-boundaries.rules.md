---
description: Nx monorepo taxonomy, project tags, dependency constraints, and encapsulation rules
globs:
  - "**/*.{ts,tsx}"
  - "**/project.json"
  - "eslint.config.mjs"
  - "tsconfig.base.json"
---

# NX ARCHITECTURAL BOUNDARY & LIBRARY STRUCTURE RULES

Enforce monorepo taxonomy, strict tag-based dependency boundaries, framework isolation, and encapsulation across `school-expense-ecosystem`.

## 1. Module Boundaries & Tag Governance
- **[NX-BND-01] Tag-Enforced Constraints**: Every library `project.json` MUST declare both a domain tag (`scope:auth | scope:expenses | scope:finance | scope:projects | scope:shared`) and a layer tag (`type:types | type:data-access | type:features | type:ui | type:ui-react | type:utils | type:guards`).
- **[NX-BND-02] Zero Boundary Violations**: Strictly obey `depConstraints` in `eslint.config.mjs`. Any cross-library import that violates `@nx/enforce-module-boundaries` or introduces a circular dependency is forbidden.
- **[NX-BND-03] Lazy-Loaded Feature Isolation**: Never statically import from a lazy-loaded `features` library in another library or app shell. Move shared constants, route paths, or contracts down to `types` or `utils`.
- **[NX-BND-04] Pragmatic Library Creation**: Create only the library layers a domain actively needs; do not scaffold empty placeholder libraries upfront.

## 2. Library Taxonomy & Framework Isolation
Every library under `libs/<domain>/` must serve a single architectural role and never mix Angular, React, and NestJS runtime dependencies:

1. **`types` (`type:types` — Domain Model Layer)**:
   - **Contents**: Enums, domain interfaces, entities, and API request/response contracts.
   - **Constraints**: Pure TypeScript leaf library; zero framework imports (`@angular/*`, `react`, `@nestjs/*`) or runtime logic. Single source of truth for Backend DTOs and Frontend API models.
2. **`utils` (`type:utils` — Pure Logic & Policies)**:
   - **Contents**: Framework-agnostic pure functions, mappers, validators, and UI/domain predicates.
   - **Constraints**: Depends only on `types` and pure utilities; forbidden from importing UI components, stores, or backend SDKs.
3. **`data-access` (`type:data-access` — Frontend Client Layer)**:
   - **Contents**: Angular Signal Stores (`<feature>.store.ts`), HTTP API client services (`<feature>-api.service.ts`), and view mappers.
   - **Constraints**: Forbidden from importing NestJS modules, server repositories, or `features` components.
4. **`data-access-backend` (`type:data-access` — Backend Core Layer)**:
   - **Contents**: NestJS domain services (`<feature>.service.ts`), abstract repository contracts (`repositories/abstracts/`), Firestore adapters (`repositories/infrastructure/`), domain exceptions (`exceptions/`), and static access policies (`policies/`).
   - **Constraints**: Forbidden from importing Angular, React, or browser APIs.
5. **`features` (`type:features` — Frontend Smart Layer)**:
   - **Contents**: Routable pages, smart containers, modals/drawers, and route configs (`*.routes.ts`).
   - **Constraints**: Use `data-access` Signal Stores for shared, multi-component, or paginated state; direct `*-api.service.ts` / `httpResource` calls are allowed for isolated single-component actions. Forbidden from injecting raw `HttpClient`.
6. **`features-backend` (`type:features` — Backend Presentation Layer)**:
   - **Contents**: NestJS controllers (`*.controller.ts`), validated DTOs (`dtos/**`), and endpoint decorators.
   - **Constraints**: Forbidden from containing business logic, financial calculations, or direct database access.
7. **`ui` & `ui-react` (`type:ui` / `type:ui-react` — Presentational Layer)**:
   - **Contents**: Stateless Angular components (`ui`) or stateless React components (`ui-react`).
   - **Constraints**: Pure props/inputs and events/outputs only; forbidden from injecting Stores, API services, `HttpClient`, or `Router`.
8. **`guards-backend` / `guards-frontend` (`type:guards` — Execution Policies)**:
   - **Contents**: Auth guards, RBAC role guards, HTTP interceptors, and membership policies.

## 3. Encapsulation, Barrel Exports & Inheritance
- **[NX-ENC-01] Path Aliases vs. Intra-Library Imports**:
  - Cross-library imports MUST use root path aliases from `tsconfig.base.json` (e.g., `@school-expense-ecosystem/finance/types`).
  - Intra-library imports MUST use relative paths (`./...`)—never import a library's own path alias inside itself (prevents barrel circular dependencies).
  - Deep relative imports reaching into another library's internal files (`../../src/lib/...`) are strictly prohibited.
- **[NX-ENC-02] Minimal Public Surface (`src/index.ts`)**: Export only public contracts, stores, services, and components from `src/index.ts`. Keep concrete `Firestore*Repository` adapters and internal helpers unexported.
- **[NX-ENC-03] No Cross-Domain Inheritance**: Classes in one business domain (`libs/finance/**`) must NEVER extend classes from another business domain (`libs/projects/**`). Shared base abstractions belong exclusively in `@school-expense-ecosystem/shared/*`.