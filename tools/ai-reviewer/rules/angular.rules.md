---
description: Angular v22+ architecture, pragmatic file organization, Signals, styling, i18n, and testing standards
globs:
  - "apps/mfe-shell-angular/**/*.{ts,html,scss}"
  - "libs/*/{features,ui,data-access,guards-frontend,utils}/**/*.{ts,html,scss}"
---

# ANGULAR ARCHITECTURAL & FRONTEND STANDARDS (v22+)

Enforce modern Angular v22+ reactivity, strict Nx layer boundaries, pragmatic code organization, design tokens, i18n, and unit testing.

## 1. Pragmatic Organization & Evolutionary Extraction (YAGNI)
- **[NG-ORG-01] Co-location First**: Keep helper logic, view mappers, and UI permission checks co-located inside the owning component or Signal Store while used in only one place. Do NOT create empty folders or boilerplate files upfront.
- **[NG-ORG-02] Rule of Three (Extraction Triggers)**: Extract logic into dedicated files only when at least one trigger applies:
  1. Reused across **2 or more** components/features.
  2. Branching/transformation logic exceeds ~35 lines and obscures the main component/store flow.
  3. Complex edge cases require isolated unit testing.
- **[NG-ORG-03] Canonical Locations (When Extracted)**:
  - Repeated role/status visibility checks → `utils/src/lib/policies/<domain>-ui.policy.ts` (pure functions consumed by `computed()`).
  - Shared DTO-to-ViewModel transformations → `data-access/src/lib/mappers/<feature>.mapper.ts`.
  - Shared cross-field/budget form rules → `utils/src/lib/validators/<feature>.validators.ts`.

## 2. Core Conventions & Code Hygiene
- **[NG-TS-01] Strict Typing**: Never use `any` or non-null assertions (`!`). Use `unknown`, strict domain interfaces from `@school-expense-ecosystem/*/types`, and explicit type guards.
- **[NG-TS-02] Clean Imports & Comments**: Write all code comments in English and remove unused imports immediately. Never statically import lazy-loaded feature libraries across Nx boundaries.
- **[NG-TS-03] Single Responsibility**: Keep components focused on view orchestration. Move pure derivations into `computed()` signals or local pure functions.

## 3. Angular v22+ Reactivity, RxJS Interop & Routing
- **[NG-FW-01] v22 Defaults**: Omit `standalone: true` and `changeDetection: ChangeDetectionStrategy.OnPush` in `@Component` metadata (both are enabled by default in Angular v22+).
- **[NG-FW-02] External Template & Style Files**: Always separate component markup and styles into dedicated `.html` and `.scss` files using `templateUrl` and singular `styleUrl`. Inline `template` and `styles` are forbidden in production components (permitted only for minimal test-host wrappers inside `*.spec.ts`).
- **[NG-FW-03] Signal-First Component APIs**: Use `input()`, `input.required()`, `output()`, `model()`, and `@Component({ host: { ... } })`. Legacy `@Input()`, `@Output()`, `EventEmitter`, `@HostBinding`, and `@HostListener` are forbidden.
- **[NG-FW-04] Synchronous State & Declarative Reads (Signals)**: Use `signal()`, `computed()`, and `linkedSignal()` for synchronous UI/domain state, and `httpResource` / `rxResource` for declarative read queries. Never call `.mutate()` on signals (use `.set()` or `.update()`).
- **[NG-FW-05] Asynchronous Streams & RxJS Interop**: Reserve RxJS (`Observable`) for time-based event streams (`debounceTime`, `throttleTime`), request cancellation/race-condition control (`switchMap`), real-time listeners (e.g., Firestore `onSnapshot`), and imperative HTTP mutations (`POST`/`PUT`/`DELETE` in `*-api.service.ts`). Bridge streams into Signals at the Store boundary via `toSignal()` (always provide `initialValue` unless `requireSync: true`), and use `toObservable()` only when driving an async pipeline from a Signal. Avoid manual `.subscribe()` in components; if unavoidable, clean up with `takeUntilDestroyed()`.
- **[NG-FW-06] Effect Discipline**: Never use `effect()` to derive or synchronize state (use `computed()` or `linkedSignal()` instead). Reserve `effect()` strictly for imperative side effects (DOM APIs, `localStorage`, canvas rendering).
- **[NG-FW-07] Forms**: Use typed Reactive Forms (`FormBuilder` / `FormGroup` / `FormControl`) or Signal Forms (`@angular/forms/signals`). Template-driven forms (`ngModel`) are forbidden.
- **[NG-RTR-01] Functional Routing**: Use functional route guards (`CanActivateFn`) and lazy loading (`loadComponent` / `loadChildren`) in `*.routes.ts`. Class-based guards are forbidden.

## 4. Templates, i18n & Accessibility
- **[NG-TPL-01] Modern Control Flow**: Use `@if`, `@for` (with mandatory `track`), and `@switch`. Legacy structural directives (`*ngIf`, `*ngFor`, `*ngSwitch`) are forbidden.
- **[NG-TPL-02] Targeted Imports & Bindings**: Do not import `CommonModule`; import standalone pipes/directives (`CurrencyPipe`, `DatePipe`, `DecimalPipe`). Use `[class.name]` / `[style.prop]` instead of `ngClass` / `ngStyle`, and `NgOptimizedImage` (`ngSrc`) for static assets.
- **[NG-I18N-01] Transloco & Currency**: Never hardcode user-facing UI text; route all labels, tooltips, and validation messages through Transloco (`en` and `zh-TW` locales). Format all monetary amounts in `TWD`.
- **[NG-A11Y-01] Accessibility**: Meet WCAG AA contrast and keyboard navigation standards. Add explicit `aria-label` attributes to all icon-only buttons, dialogs, drawers, and form controls.

## 5. Styles & Design Tokens (`*.scss`)
- **[NG-CSS-01] Encapsulation**: `::ng-deep` is forbidden. Customize Angular Material exclusively via official CSS custom properties / theme tokens or `:host` styles.
- **[NG-CSS-02] Theme Tokens**: Never hardcode HEX or RGB colors (`#fff`, `rgb(...)`). Use semantic CSS variables (`var(--color-*)`, `var(--surface-*)`, `var(--text-*)`) to preserve Light/Dark theme parity with React MFEs.
- **[NG-CSS-03] Layout**: Use CSS Grid and Flexbox for component layouts.

## 6. Nx Frontend Layer Boundaries (Hard Constraints)
- **[NG-NX-01] Dumb UI (`libs/*/ui/*`)**: Pure presentational components using `input()` and `output()` only. Forbidden from injecting Signal Stores, API services, `HttpClient`, or `Router`.
- **[NG-NX-02] Smart Features (`libs/*/features/*`)**:
  - Use a domain Signal Store (`libs/*/data-access`) whenever state is shared across 2+ components, persists across route/tab navigation, or manages pagination/filter state.
  - Direct calls to stateless `*-api.service.ts` methods (or `httpResource`) are permitted inside Smart Features for isolated, single-component ephemeral actions (e.g., modal submission, join-code check, file export).
  - Injecting raw `HttpClient` directly into `features` components is strictly forbidden.
- **[NG-NX-03] Centralized Master Data**: Consume shared lookup data (faculties, categories, fiscal years) directly from `MasterDataStore` signals (`masterDataStore.faculties()`). Duplicate API fetches in feature libraries are forbidden.

## 7. Unit Testing (`*.spec.ts`)
- **[NG-TEST-01] Test Hygiene**: Never commit focused or skipped tests (`fit`, `fdescribe`, `xit`, `xdescribe`).
- **[NG-TEST-02] Modern TestBed**: Use `provideHttpClient()` and `provideHttpClientTesting()` instead of `HttpClientTestingModule`. Import standalone components directly in `TestBed.configureTestingModule({ imports: [...] })`.
- **[NG-TEST-03] Signal & Store Mocking**: Assert signals via function calls (`expect(component.totalBudget()).toBe(100000)`). In Feature component tests, mock the domain Signal Store (stubbed signals + spy methods) rather than `HttpClient`.