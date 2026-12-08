# ANGULAR ARCHITECTURAL & FRONTEND STANDARDS (v22+)

Enforce modern Angular v22+ reactivity, strict Smart/Dumb separation, design tokens, and accessibility across `apps/mfe-*` and `libs/*/{features,ui,data-access}`.

## 1. TypeScript & Core Conventions
- **Strict Typing**: Avoid `any` and non-null assertions (`!`). Use `unknown`, strict interfaces from `@school-expense-ecosystem/*/types`, and type inference where obvious.
- **Single Responsibility**: Keep components focused on presentation/orchestration; extract complex transformations into pure utility functions or computed signals.

## 2. Angular v22+ Framework Standards
- **Defaults**: Do NOT explicitly write `standalone: true` or `changeDetection: ChangeDetectionStrategy.OnPush` (both are enabled by default in Angular v22+).
- **Dependency Injection & Services**:
  - Always use the `inject()` function. Constructor parameter injection is forbidden.
  - Use standard `@Injectable({ providedIn: 'root' })` for singleton services and stores.
- **Signals Over Legacy Decorators**:
  - Strictly forbid `@Input()`, `@Output()`, `EventEmitter`, `@HostBinding`, and `@HostListener`.
  - Use signal-based `input()`, `input.required()`, `output()`, `model()`, and the decorator `host: { ... }` property.
  - Derive state with `computed()` and synchronize dependent state with `linkedSignal()`. Never call `.mutate()` on signals; use `.set()` or `.update()`.
- **Forms**:
  - Use Reactive Forms (`FormBuilder` / typed `FormGroup` / `FormControl`) or Signal Forms (`@angular/forms/signals`). Template-driven forms (`ngModel`) are forbidden.
- **Templates & Bindings**:
  - Use native control flow (`@if`, `@for` with `track`, `@switch`). Legacy `*ngIf`, `*ngFor`, and `*ngSwitch` are forbidden.
  - Do not import `CommonModule`; import targeted pipes/directives (`CurrencyPipe`, `DatePipe`, `DecimalPipe`).
  - Use native `[class.foo]` / `[style.bar]` bindings instead of `ngClass` and `ngStyle`.
  - Use `NgOptimizedImage` (`ngSrc`) for static images (excluding inline base64 data URIs).

## 3. Styles & Design Tokens (`*.scss`)
- **View Encapsulation**: `::ng-deep` is strictly forbidden. Customize Angular Material via official CSS custom properties / theme tokens or component host styles.
- **Design Tokens**: Never hardcode HEX or RGB colors (e.g., `#ffffff`, `rgb(0, 0, 0)`). Use centralized CSS custom properties (`var(--color-*)`, `var(--surface-*)`, `var(--text-*)`).
- **Layout**: Use native CSS Grid and Flexbox.

## 4. Nx Frontend Layer Boundaries
- **Presentational Components (`libs/*/ui/*`)**:
  - Must remain pure "Dumb Components" receiving data via `input()` and emitting actions via `output()`.
  - Strictly forbidden from injecting Signal Stores, API services, `HttpClient`, or `Router`.
- **Feature / Container Components (`libs/*/features/*`)**:
  - Orchestrate UI state through domain Signal Stores in `libs/*/data-access`.
  - Strictly forbidden from injecting `HttpClient` or calling raw `*-api.service.ts` directly.
- **Centralized Master Data**:
  - Consume shared institutional lookup data (faculties, categories, academic years) directly from `MasterDataStore` signals (e.g., `masterDataStore.faculties()`). Duplicated local faculty fetches are forbidden.

## 5. Accessibility (a11y)
- Comply with WCAG AA contrast and focus standards.
- Provide explicit `aria-label` attributes on icon-only buttons, dialogs, drawers, and form controls, ensuring full keyboard navigation.

## 6. Unit Testing Standards (`*.spec.ts`)
- **No Focused/Skipped Tests**: `fit()`, `fdescribe()`, `xit()`, and `xdescribe()` must never be committed.
- **Modern TestBed Setup**: Use `provideHttpClient()` and `provideHttpClientTesting()` instead of legacy `HttpClientTestingModule`. Import standalone components directly in `TestBed.configureTestingModule({ imports: [...] })`.
- **Signal Verification & Store Mocking**:
  - Evaluate signals directly as functions (`expect(component.totalBudget()).toBe(100000)`).
  - In Feature component tests, mock the domain Signal Store (providing stubbed signals and spy methods) rather than mocking `HttpClient`.