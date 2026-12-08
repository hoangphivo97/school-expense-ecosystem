# NESTJS ARCHITECTURAL & DESIGN RULES

Enforce clean layering, database portability, strict authorization, input validation, and type safety across `apps/backend/**`, `libs/**/features-backend`, and `libs/**/data-access-backend`.

## 1. Controller & Authorization Layer (`features-backend`)
- **Thin Controller Principle**: Controllers only parse validated inputs, delegate execution to an injected domain service (`<feature>.service.ts`), and return typed domain responses.
- **Mandatory RBAC Decorators**: Any controller protected by `RolesGuard` MUST declare explicit `@Roles(...)` metadata on the controller or individual route handlers. Never leave guarded endpoints without `@Roles(...)`.
- **Forbidden in Controllers**:
  - Business logic, financial calculations, or manual data mapping.
  - Direct injection of repositories (abstract or concrete) or database instances.
  - Ad-hoc `try/catch` blocks returning raw HTTP status objects instead of letting domain exceptions propagate to the global exception filter.

## 2. Input Validation & DTO Architecture (`features-backend/src/lib/dtos`)
- **Explicit DTOs**: Every `@Body()`, `@Query()`, and `@Param()` parameter MUST be typed with a dedicated DTO class implementing or deriving from `@school-expense-ecosystem/<domain>/types`.
- **Validation & Coercion**:
  - Decorate all DTO properties with `class-validator` rules (`@IsString()`, `@IsNumber()`, `@IsEnum()`, `@Min()`, `@IsNotEmpty()`, `@IsOptional()`).
  - Use `@Type(() => Number)` or `@Type(() => Date)` from `class-transformer` on `@Query()` and `@Param()` DTOs.

## 3. Domain Service & Policy Layer (`data-access-backend`)
- **Strict Abstract Repository Dependency (Database Portability)**:
  - Domain services (`<feature>.service.ts`) MUST depend exclusively on `abstract` repository contracts defined in `repositories/abstracts/` (e.g., `DepartmentFundRepository`).
  - **Zero Tolerance**: Injecting concrete infrastructure implementations (e.g., `FirestoreDepartmentFundRepository`) or `BaseFirestoreRepository` into a domain service is strictly prohibited.
- **Dependency Injection**: Use standard constructor injection with `private readonly` tokens. Never instantiate services or repositories manually with `new`.
- **Resource-Level Authorization (ReBAC)**: Separate role checks (`@Roles`) from resource scope/ownership checks (e.g., verifying `user.facultyId === targetFacultyId` for `LEVEL_2_DEAN`) using dedicated policy classes or explicit service guards.
- **Domain Exceptions**: Throw strongly typed domain exceptions defined in `data-access-backend/src/lib/exceptions/` (extending NestJS `HttpException` subclasses) when business invariants fail.
- **Structured Logging**: Use NestJS `Logger` (`private readonly logger = new Logger(ServiceName.name)`). `console.log` is strictly forbidden.

## 4. Strict Type Safety & Testing Standards
- **Zero `any` & Non-Null Assertions**: `@typescript-eslint/no-explicit-any` and postfix `!` are strictly prohibited across both production (`*.ts`) and test (`*.spec.ts`) files.
- **Production Type Narrowing**: In production code (`*.ts`), double-assertion casting (`as unknown as TargetType`) is forbidden. Use `unknown`, generics, or explicit Type Guard predicates (`value is TargetType`).
- **Test Mocking (`*.spec.ts`)**:
  - Double-assertion casting (`as unknown as TargetType`) is permitted **exclusively inside `*.spec.ts` files** when constructing partial mock objects.
  - Always type mock authenticated users strictly with `AuthenticatedUser` and purge unused imports.