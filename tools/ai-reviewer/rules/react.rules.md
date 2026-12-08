---
trigger: glob
description: React 19 plug-and-play Micro-Frontend architecture, Extension Slots, Host interop, styling parity, and testing standards
globs:
  - "apps/mfe-remote-react/**/*.{ts,tsx,scss,css}"
  - "libs/**/ui-react/**/*.{ts,tsx,scss,css}"
---

# REACT 19 PLUG-AND-PLAY MFE & PLUGIN ARCHITECTURE RULES

Enforce modular plug-and-play isolation, clean Extension Slot contracts, fault tolerance, scoped theme tokens, and React 19 best practices across `mfe-remote-react` and `libs/**/ui-react`.

## 1. Plug-and-Play Plugin Architecture & Host Interop
- **[RCT-MFE-01] Self-Contained & Decoupled Plugins**: Design every plugin as an independent, removable module. Angular domain features MUST render plugins via named Extension Slots (e.g., `reports.charts`, `expenses.receipt-addon`) and manifest registration—never hardcode plugin imports inside Angular feature components so any plugin can be unplugged without modifying host domain code.
- **[RCT-MFE-02] Standardized Plugin Contract (`MfePluginDefinition`)**: Every exposed Module Federation entry point (`apps/mfe-remote-react/src/plugins/*`) MUST export a typed plugin definition (`id`, `slot`, `mount(container, context)`, `unmount()`) consuming a standardized `MfePluginContext<TData>` (`data`, `locale`, `theme`, `onEvent`).
- **[RCT-MFE-03] Clean Lifecycle & Zero Host Pollution**: `unmount()` MUST call `root.unmount()` and clean up all timers, listeners, and subscriptions. Plugins MUST NOT mutate DOM outside their mounted container or directly read/write host `localStorage` / auth tokens.
- **[RCT-MFE-04] Fault Isolation (Graceful Degradation)**: Wrap every plugin root in a React `ErrorBoundary` so a runtime failure or offline remote degrades gracefully to a fallback UI without crashing `mfe-shell-angular`.
- **[RCT-MFE-05] Single Remote Registry**: Expose new plugins as additional entries in `mfe-remote-react` rather than creating separate React MFE applications.

## 2. Pragmatic Organization & Code Hygiene (YAGNI)
- **[RCT-ORG-01] Co-location First**: Keep plugin sub-components, formatters, and hooks co-located inside `apps/mfe-remote-react/src/plugins/<plugin-name>/` while used by a single plugin. Extract stateless primitives into `@school-expense-ecosystem/shared/ui-react` only when reused across 2 or more plugins.
- **[RCT-TS-01] Strict Typing & English Comments**: Never use `any`, non-null assertions (`!`), or implicit `React.FC` children. Import shared domain models from `@school-expense-ecosystem/*/types`, write all comments in English, and purge unused imports immediately.

## 3. React 19 Component & Hook Standards
- **[RCT-FW-01] Functional Components Only**: Class components and legacy lifecycle methods are forbidden. Use modern React 19 functional components and hooks.
- **[RCT-FW-02] Pure Render & Effect Discipline**: Compute derived values directly during render (or `useMemo` only for expensive computations)—never use `useEffect` + `useState` to synchronize derived state. Reserve `useEffect` strictly for external DOM/canvas synchronization or subscriptions, always returning a cleanup function.
- **[RCT-FW-03] Stable Keys & Callbacks**: Never use array index as `key` on dynamic lists. Memoize callback props passed to heavy visualizations or memoized children with `useCallback`.

## 4. Styling, Theme Parity & i18n
- **[RCT-CSS-01] Style Isolation**: Always use CSS Modules (`*.module.scss`) or a scoped `.mfe-react-plugin` wrapper class so plugin styles never leak into or collide with Angular Material styles in the host shell.
- **[RCT-CSS-02] Shared Design Tokens**: Never hardcode HEX or RGB colors (`#fff`, `rgb(...)`). Consume the host's semantic CSS custom properties (`var(--color-*)`, `var(--surface-*)`, `var(--text-*)`) so Light/Dark mode switches automatically with the Angular shell.
- **[RCT-I18N-01] Self-Contained Localization & Currency**: Bundle plugin-specific translation dictionaries locally inside the plugin (switched via host-provided `locale`: `en` / `zh-TW`) so unplugging a plugin leaves no orphan keys in the host. Format all monetary values in `TWD`.

## 5. Nx Layer Boundaries & Testing (`*.spec.tsx`)
- **[RCT-NX-01] Presentational Purity (`libs/**/ui-react`)**: Keep shared React UI components stateless and presentational—forbidden from importing Angular packages, backend libraries, or direct HTTP clients.
- **[RCT-TEST-01] React Testing Library Standards**: Never commit `fit`, `fdescribe`, `xit`, or `xdescribe`. Test rendered output, error fallback behavior, accessibility roles, and callback invocations via `@testing-library/react`.