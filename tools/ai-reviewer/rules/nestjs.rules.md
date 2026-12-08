---
description: NestJS clean architecture, RBAC/ReBAC security, DTO validation, state machines, and strict typing
globs:
  - "apps/backend/**/*.ts"
  - "libs/**/features-backend/**/*.ts"
  - "libs/**/data-access-backend/**/*.ts"
  - "libs/**/guards-backend/**/*.ts"
---

# NESTJS ARCHITECTURAL & DESIGN RULES

Enforce clean hexagonal layering, database portability, strict authorization, input validation, and type safety across `apps/backend/**` and backend libraries.

## 1. Controller & Authorization Layer (`features-backend`)
- **[NEST-CTRL-01] Thin Controller Principle**: Controllers only parse validated inputs, delegate execution to an injected domain service (`<feature>.service.ts`), and return typed domain responses.
- **[NEST-CTRL-02] Mandatory RBAC Decorators**: Any controller or route protected by `RolesGuard` MUST declare explicit `@Roles(...)` metadata. Never leave guarded endpoints without `@Roles(...)`.
- **[NEST-CTRL-03] Forbidden in Controllers**:
  - Business logic, state transitions, financial calculations, or manual data mapping.
  - Direct injection of repositories (abstract or concrete) or database instances.
  - Ad-hoc `try/catch` blocks returning raw HTTP status objects instead of letting domain exceptions propagate to the global exception filter.

## 2. Input Validation, DTOs & Identity Trust (`features-backend/src/lib/dtos`)
- **[NEST-DTO-01] Explicit Typed DTOs**: Every `@Body()`, `@Query()`, and `@Param()` parameter MUST use a dedicated DTO class implementing or deriving from `@school-expense-ecosystem/<domain>/types` (use `@nestjs/swagger` mapped types like `PickType`/`OmitType`/`PartialType` to avoid property drift).
- **[NEST-DTO-02] Validation & Nested Coercion**:
  - Decorate all DTO properties with `class-validator` rules (`@IsString()`, `@IsNumber()`, `@IsEnum()`, `@Min()`, `@IsNotEmpty()`, `@IsOptional()`).
  - Always pair `@ValidateNested({ each: true })` with `@Type(() => ChildDto)` on nested object/array properties (e.g., procurement line items).
  - Use `@Type(() => Number)` or `@Type(() => Date)` from `class-transformer` on `@Query()` and `@Param()` DTOs.
- **[NEST-DTO-03] Never Trust Client Identity Fields**: Extract `userId`, `role`, `userType`, and `facultyId` exclusively from `@CurrentUser() user: AuthenticatedUser`. Never accept or trust caller identity/role/status fields from `@Body()` or `@Query()`.

## 3. Domain Service, Policies & Module Wiring (`data-access-backend`)
- **[NEST-SVC-01] Strict Abstract Repository Dependency**: Domain services (`<feature>.service.ts`) MUST depend exclusively on `abstract` repository contracts from `repositories/abstracts/` (e.g., `DepartmentFundRepository`). Injecting concrete `Firestore*Repository` classes or `BaseFirestoreRepository` into a service is strictly prohibited.
- **[NEST-SVC-02] Module Encapsulation**: Bind abstract repository tokens to concrete Firestore adapters inside `<Domain>DataAccessBackendModule` (`{ provide: AbstractRepo, useClass: FirestoreRepo }`) and export ONLY domain services—never export concrete infrastructure repositories.
- **[NEST-SVC-03] Cross-Domain Orchestration**: Communicate across business domains strictly through exported Domain Services (never inject another domain's repository). Resolve bidirectional domain workflows via Domain Events (`EventEmitter2`) rather than `forwardRef()`.
- **[NEST-SVC-04] Explicit State Transitions**: Validate multi-step lifecycle transitions (`ExpenseStatus`, `ProjectStatus`, `UserStatus`) against an explicit transition map (`Record<Status, Status[]>`) before mutating state.
- **[NEST-SVC-05] Resource-Level Authorization (ReBAC)**: Separate coarse `@Roles(...)` checks from resource ownership/scope checks (`user.facultyId === targetFacultyId`, `ADVISOR_TEACHER` assignment). Keep simple one-off checks inline; extract reused or multi-role matrices into pure static policy classes under `policies/<domain>-access.policy.ts`.
- **[NEST-SVC-06] Domain Exceptions & PII-Safe Logging**: Throw strongly typed exceptions from `data-access-backend/src/lib/exceptions/` (extending `HttpException` subclasses). Use NestJS `Logger` (`private readonly logger = new Logger(ServiceName.name)`), never `console.log`, and never log tokens, bank details, or raw PII.

## 4. Strict Type Safety & Testing Standards
- **[NEST-TS-01] Zero `any` & Non-Null Assertions**: `@typescript-eslint/no-explicit-any` and postfix `!` are strictly prohibited in both production (`*.ts`) and test (`*.spec.ts`) files.
- **[NEST-TS-02] Production Type Narrowing**: In production code (`*.ts`), double-assertion casting (`as unknown as TargetType`) is forbidden. Use `unknown`, generics, or explicit Type Guard predicates (`value is TargetType`).
- **[NEST-TS-03] Test Mocking (`*.spec.ts`)**: Double-assertion casting (`as unknown as TargetType`) is permitted **exclusively inside `*.spec.ts` files** when constructing partial mock objects. Always type mock users strictly with `AuthenticatedUser` and purge unused imports.