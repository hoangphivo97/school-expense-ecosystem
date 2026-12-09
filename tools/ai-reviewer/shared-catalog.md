---
trigger: glob
description: Catalog of existing shared utilities, stores, and UI helpers to prevent duplicate implementations
globs:
  - "apps/**/*.{ts,tsx}"
  - "libs/**/*.{ts,tsx}"
---

# SHARED UTILITIES & REUSABLE HELPERS CATALOG

- **[SHARED-DRY-01] Reuse Existing Shared Primitives**: Before writing new helpers, stores, pipes, or test harnesses, verify if the capability already exists below. Flag duplicate implementations during PR review and import from the canonical library barrel (`@school-expense-ecosystem/shared/*`).

---

## 1. Reactive & Signal Utilities (`@school-expense-ecosystem/shared/utils`)
- **`toDebouncedSignal<T>(source: Signal<T>, delay = 300): Signal<T>`**
  - **Purpose**: Creates a debounced read-only Signal from a source Signal with automatic cleanup.
  - **Violation Trigger**: Implementing manual `setTimeout` or RxJS `debounceTime` solely to debounce an existing Signal value (keep RxJS `debounceTime` + `switchMap` only when driving async HTTP streams directly from event observables).
- **`trackLoading<T>(loadingSignal: WritableSignal<boolean>)`**
  - **Purpose**: RxJS operator that sets `loadingSignal` to `true` on subscription (`defer`) and resets to `false` on completion or error (`finalize`).
  - **Violation Trigger**: Manually toggling `loading.set(true)` / `loading.set(false)` across `tap`, `catchError`, or `finalize` blocks.

## 2. Date & Persistence Mapping Utilities (`@school-expense-ecosystem/shared/utils`)
- **`tsToMs(ts: Timestamp): number` & `tsToDate(ts: Timestamp): Date | null`**
  - **Scope**: **Backend `repositories/infrastructure/` ONLY** (per `[FS-HEX-04]`, Firestore `Timestamp` must never leak into services or frontend libraries).
  - **Purpose**: Safely converts Firestore `Timestamp` instances/serialized objects to epoch milliseconds or `Date` during persistence-to-domain mapping.
  - **Violation Trigger**: Writing manual `ts.seconds * 1000` arithmetic inside Firestore repository adapters.
- **`CustomDateAdapter`**
  - **Scope**: Angular Frontend (`apps/mfe-shell-angular`, `libs/*/features`).
  - **Purpose**: Standard Angular Material Date Adapter enforcing `DD/MM/YYYY` display format.
  - **Violation Trigger**: Writing custom `DD/MM/YYYY` date parsing/formatting routines in feature libraries.

## 3. Media & File Processing (`@school-expense-ecosystem/shared/utils`)
- **`compressImage(file: File, maxWidth = 1920, maxHeight = 1080, quality = 0.8): Promise<File>`**
  - **Purpose**: Compresses receipt/attachment images off-screen via HTML5 Canvas while preserving aspect ratio.
  - **Violation Trigger**: Creating off-screen `<canvas>` elements manually inside components or services to resize/compress images.

## 4. UI Data Formatting, Forms & Shared Stores
- **`createFilterOptionsFromEnum<T>(enumObj: T, translationPrefix: string, allLabelKey = 'shared.filter.all')`** (`@school-expense-ecosystem/shared/utils`)
  - **Purpose**: Converts a TypeScript `enum` into `{ value, labelKey }[]` dropdown options with an appended `ALL` option.
  - **Violation Trigger**: Writing manual `Object.values(Enum)` mapping loops in components to build filter dropdowns.
- **`isMonthFilter(p)` / `isYearFilter(p)`** (`@school-expense-ecosystem/shared/utils`)
  - **Purpose**: Type guards narrowing report filter payloads to `{ year, month }` or `{ year }`.
- **`MasterDataStore`** (`@school-expense-ecosystem/shared/data-access`)
  - **Purpose**: Centralized Signal Store providing institutional lookup signals (`faculties()`, categories, fiscal years).
  - **Violation Trigger**: Fetching faculty lists or lookup tables directly inside domain stores/components (`[NG-NX-03]`).
- **`FormErrorSignalPipe` & `ConfirmDialogComponent`** (`@school-expense-ecosystem/shared/ui`)
  - **Purpose**: Standardized form control validation error rendering and confirmation modal dialogs.
  - **Violation Trigger**: Duplicating boilerplate `@if (control.hasError(...))` error message blocks or building one-off confirmation dialogs.

## 5. Error Handling & Normalization (`@school-expense-ecosystem/shared/utils`)
- **`getFriendlyErrorMessage(error: unknown): DialogError`**
  - **Purpose**: Normalizes Firebase Auth, NestJS HTTP (`400`/`401`/`403`/`409`/`500`), and domain error codes into structured `DialogError` objects (`title`, `errorMsg`, `hint`).
  - **Violation Trigger**: Parsing raw HTTP status codes or Firebase error strings directly inside UI components.

## 6. Unit Testing Helpers (`@school-expense-ecosystem/shared/test-utils`)
- **`provideSharedTranslocoTesting(extraLangs?)`**
  - **Purpose**: Preconfigured Transloco testing harness loaded with shared dictionaries (`enCommon`, `enShared`, `twCommon`, `twShared`).
  - **Violation Trigger**: Configuring raw `TranslocoTestingModule.forRoot(...)` blocks or mocking shared translation keys manually in `*.spec.ts`.